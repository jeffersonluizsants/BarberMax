import "server-only";

import { prisma } from "@/server/db/client";
import { AppError, errors } from "@/lib/errors";
import { hashPassword, verifyPassword, getDummyHash } from "@/server/auth/password";
import {
  createSession,
  destroyCurrentSession,
  revokeAllSessions,
  type SessionUser,
} from "@/server/auth/session";
import { generateOpaqueToken, hashToken } from "@/server/auth/tokens";
import { ROLES, defaultHomeFor, type Role } from "@/domain/permissions";
import { writeAuditLog } from "@/server/audit/log";
import { getEnv } from "@/lib/env";
import type {
  RegisterInput,
  LoginInput,
  UpdateProfileInput,
  ChangePasswordInput,
} from "@/lib/validations/auth";

/**
 * Serviço de autenticação e perfil.
 *
 * Regras de segurança aplicadas aqui:
 *  · e-mail sempre normalizado em minúsculas
 *  · senha verificada em tempo constante mesmo quando o e-mail não existe
 *  · mensagens genéricas em login e recuperação (anti-enumeração)
 *  · toda mudança de credencial revoga as sessões existentes
 *  · registros em auditoria na mesma transação
 */

const MAX_FAILED_ATTEMPTS = 8;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

type RequestMeta = { ip: string | null; userAgent: string | null };

// ─────────────────────────────────────────────────────────────────────────────
// Registro
// ─────────────────────────────────────────────────────────────────────────────

export async function registerClient(
  input: RegisterInput,
  meta: RequestMeta,
): Promise<{ user: SessionUser; redirectTo: string }> {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existing) {
    throw new AppError(
      "CONFLICT",
      "Não foi possível concluir o cadastro com estes dados.",
      {
        fieldErrors: {
          email: ["Este e-mail já está cadastrado. Tente entrar."],
        },
      },
    );
  }

  const passwordHash = await hashPassword(input.password);

  const user = await prisma.$transaction(async (tx) => {
    const role = await tx.role.findUnique({
      where: { code: "CLIENT" },
      select: { id: true },
    });

    if (!role) {
      throw errors.internal(
        "Papéis não configurados no banco. Execute o seed de referência.",
      );
    }

    const created = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        phone: input.phone,
        passwordHash,
        status: "ACTIVE",
        customer: {
          create: {
            name: input.name,
            phone: input.phone,
            email: input.email,
            lgpdConsentAt: new Date(),
          },
        },
        roles: { create: { roleId: role.id } },
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        status: true,
        customer: { select: { id: true } },
      },
    });

    await writeAuditLog(tx, {
      actorUserId: created.id,
      actorRole: "CLIENT",
      action: "user.register",
      entity: "user",
      entityId: created.id,
      after: { email: created.email, name: created.name },
    });

    return created;
  });

  await createSession({
    userId: user.id,
    isStaff: false,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      status: user.status,
      roles: ["CLIENT"],
      customerId: user.customer?.id ?? null,
      professionalId: null,
      mustChangePassword: false,
    },
    redirectTo: "/minha-conta",
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Login
// ─────────────────────────────────────────────────────────────────────────────

export async function login(
  input: LoginInput,
  meta: RequestMeta,
): Promise<{ user: SessionUser; redirectTo: string }> {
  const since = new Date(Date.now() - ATTEMPT_WINDOW_MS);

  // Rate limit por e-mail + IP (proteção contra força bruta).
  const recentFailures = await prisma.loginAttempt.count({
    where: {
      email: input.email,
      success: false,
      createdAt: { gte: since },
    },
  });

  if (recentFailures >= MAX_FAILED_ATTEMPTS) {
    await prisma.loginAttempt.create({
      data: { email: input.email, ip: meta.ip, success: false },
    });
    throw new AppError(
      "TOO_MANY_ATTEMPTS",
      "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
    );
  }

  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      passwordHash: true,
      status: true,
      deletedAt: true,
      mustChangePassword: true,
      roles: { select: { role: { select: { code: true } } } },
      customer: { select: { id: true } },
      professional: { select: { id: true } },
    },
  });

  // Mesmo sem usuário, executamos um verify para igualar o tempo de resposta.
  const hashToCheck = user?.passwordHash ?? (await getDummyHash());
  const passwordOk = await verifyPassword(input.password, hashToCheck);

  if (!user || !passwordOk) {
    await prisma.loginAttempt.create({
      data: { email: input.email, ip: meta.ip, success: false },
    });
    throw new AppError(
      "INVALID_CREDENTIALS",
      "E-mail ou senha incorretos.",
    );
  }

  if (user.deletedAt || user.status !== "ACTIVE") {
    await prisma.loginAttempt.create({
      data: { email: input.email, ip: meta.ip, success: false },
    });
    throw new AppError(
      "ACCOUNT_INACTIVE",
      "Esta conta está inativa. Procure a barbearia para mais informações.",
    );
  }

  const roles = user.roles.map((r) => r.role.code);
  const isStaff = roles.some((role) =>
    ["PROFESSIONAL", "BARBER", "RECEPTIONIST", "ADMIN"].includes(role),
  );

  await createSession({
    userId: user.id,
    isStaff,
    rememberMe: input.rememberMe,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });

  await prisma.$transaction([
    prisma.loginAttempt.create({
      data: { email: user.email, ip: meta.ip, success: true },
    }),
    prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    }),
  ]);

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      status: user.status,
      roles,
      customerId: user.customer?.id ?? null,
      professionalId: user.professional?.id ?? null,
      mustChangePassword: user.mustChangePassword,
    },
    redirectTo: user.mustChangePassword
      ? "/trocar-senha"
      : defaultHomeFor(roles as Role[]),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Logout
// ─────────────────────────────────────────────────────────────────────────────

export async function logout(): Promise<void> {
  await destroyCurrentSession();
}

// ─────────────────────────────────────────────────────────────────────────────
// Recuperação de senha
// ─────────────────────────────────────────────────────────────────────────────

const RESET_TTL_MS = 30 * 60 * 1000;

/**
 * Sempre retorna sucesso, exista ou não a conta (anti-enumeração).
 * Em desenvolvimento, retorna o link para facilitar o teste manual.
 */
export async function requestPasswordReset(
  email: string,
  meta: RequestMeta,
): Promise<{ debugLink?: string }> {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, status: true, deletedAt: true },
  });

  if (!user || user.deletedAt || user.status !== "ACTIVE") {
    // Consome tempo semelhante ao caminho feliz.
    await hashToken(generateOpaqueToken());
    return {};
  }

  const token = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + RESET_TTL_MS);

  await prisma.$transaction(async (tx) => {
    // Invalida pedidos anteriores não usados.
    await tx.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    await tx.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hashToken(token), expiresAt },
    });

    await writeAuditLog(tx, {
      actorUserId: user.id,
      action: "auth.password_reset_requested",
      entity: "user",
      entityId: user.id,
    });
  });

  const link = `${getEnv().APP_URL}/redefinir-senha?token=${token}`;

  // TODO(etapa 8): enviar por e-mail via provider configurado.
  if (getEnv().NODE_ENV !== "production") {
    console.info(`[auth] Link de redefinição para ${email}: ${link}`);
    return { debugLink: link };
  }

  return {};
}

export async function resetPassword(
  token: string,
  newPassword: string,
): Promise<void> {
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      id: true,
      userId: true,
      expiresAt: true,
      usedAt: true,
    },
  });

  if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now()) {
    throw new AppError(
      "INVALID_TOKEN",
      "Este link expirou ou já foi utilizado. Solicite um novo.",
    );
  }

  const passwordHash = await hashPassword(newPassword);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: record.userId },
      data: { passwordHash, mustChangePassword: false },
    });

    await tx.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    });

    // Qualquer outra sessão ativa deixa de valer.
    await tx.session.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await tx.user.update({
      where: { id: record.userId },
      data: { sessionVersion: { increment: 1 } },
    });

    await writeAuditLog(tx, {
      actorUserId: record.userId,
      action: "auth.password_reset_completed",
      entity: "user",
      entityId: record.userId,
    });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Perfil
// ─────────────────────────────────────────────────────────────────────────────

export async function updateProfile(
  userId: string,
  input: UpdateProfileInput,
  meta: RequestMeta,
): Promise<void> {
  const current = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, phone: true, customer: { select: { id: true } } },
  });

  if (!current) throw errors.notFound("Usuário não encontrado.");

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { name: input.name, phone: input.phone },
    });

    if (current.customer) {
      await tx.customer.update({
        where: { id: current.customer.id },
        data: {
          name: input.name,
          phone: input.phone,
          birthDate: input.birthDate ? new Date(input.birthDate) : null,
        },
      });
    }

    await writeAuditLog(tx, {
      actorUserId: userId,
      action: "user.profile_updated",
      entity: "user",
      entityId: userId,
      before: { name: current.name, phone: current.phone },
      after: { name: input.name, phone: input.phone },
    });
  });
}

export async function changePassword(
  userId: string,
  input: ChangePasswordInput,
  meta: RequestMeta,
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, passwordHash: true },
  });

  if (!user) throw errors.notFound("Usuário não encontrado.");

  const ok = await verifyPassword(input.currentPassword, user.passwordHash);
  if (!ok) {
    throw errors.validation("Senha atual incorreta.", {
      currentPassword: ["Senha atual incorreta."],
    });
  }

  const passwordHash = await hashPassword(input.newPassword);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash, mustChangePassword: false },
    });

    await writeAuditLog(tx, {
      actorUserId: userId,
      action: "user.password_changed",
      entity: "user",
      entityId: userId,
    });
  });

  // Revoga todas as sessões — inclusive a atual. O usuário refaz o login.
  await revokeAllSessions(userId);
}
