import "server-only";

import { prisma } from "@/server/db/client";
import { AppError, errors } from "@/lib/errors";
import { hashPassword } from "@/server/auth/password";
import { writeAuditLog } from "@/server/audit/log";
import type { Prisma, UserStatus } from "@/generated/prisma/client";
import type { Role } from "@/domain/permissions";

/**
 * Administração de usuários e auditoria (perfil ADMIN).
 *
 * Regras de proteção:
 *  · o último administrador ativo não pode ser desativado nem perder o papel
 *  · ninguém desativa a própria conta (evita lockout acidental)
 *  · senha nunca é lida, exibida ou registrada — só gerada e hashada
 *  · toda alteração de papel/status vai para a auditoria
 */

export type UserRow = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: UserStatus;
  roles: Role[];
  lastLoginAt: string | null;
  createdAt: string;
  mustChangePassword: boolean;
};

export type UserDetail = UserRow & {
  customerId: string | null;
  professionalId: string | null;
  anonymized: boolean;
};

const ACTIVE_STATUSES: UserStatus[] = ["ACTIVE"];

async function countActiveAdmins(tx?: Prisma.TransactionClient): Promise<number> {
  const db = tx ?? prisma;
  return db.user.count({
    where: {
      deletedAt: null,
      status: { in: ACTIVE_STATUSES },
      roles: { some: { role: { code: "ADMIN" } } },
    },
  });
}

export async function listUsers(params?: {
  query?: string;
  role?: Role;
  status?: UserStatus;
}): Promise<UserRow[]> {
  const query = params?.query?.trim();

  const rows = await prisma.user.findMany({
    where: {
      deletedAt: null,
      ...(params?.status ? { status: params.status } : {}),
      ...(params?.role
        ? { roles: { some: { role: { code: params.role } } } }
        : {}),
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: "insensitive" } },
              { email: { contains: query, mode: "insensitive" } },
              { phone: { contains: query } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      status: true,
      lastLoginAt: true,
      createdAt: true,
      mustChangePassword: true,
      roles: { select: { role: { select: { code: true } } } },
    },
    orderBy: [{ status: "asc" }, { name: "asc" }],
    take: 200,
  });

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    status: row.status,
    roles: row.roles.map((r) => r.role.code as Role),
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    mustChangePassword: row.mustChangePassword,
  }));
}

export async function getUserDetail(userId: string): Promise<UserDetail> {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      status: true,
      lastLoginAt: true,
      createdAt: true,
      mustChangePassword: true,
      deletedAt: true,
      roles: { select: { role: { select: { code: true } } } },
      customer: { select: { id: true, anonymizedAt: true } },
      professional: { select: { id: true } },
    },
  });

  if (!row) throw errors.notFound("Usuário não encontrado.");

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    status: row.status,
    roles: row.roles.map((r) => r.role.code as Role),
    lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    mustChangePassword: row.mustChangePassword,
    customerId: row.customer?.id ?? null,
    professionalId: row.professional?.id ?? null,
    anonymized: Boolean(row.customer?.anonymizedAt) || Boolean(row.deletedAt),
  };
}

const PASSWORD_ALPHABET =
  "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*";

function generatePassword(length = 16): string {
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += PASSWORD_ALPHABET[Math.floor(Math.random() * PASSWORD_ALPHABET.length)];
  }
  return out;
}

/**
 * Cria usuário. A senha temporária é gerada e devolvida UMA vez para quem
 * está criando; o usuário é obrigado a trocá-la no primeiro login.
 */
export async function createUser(
  input: {
    name: string;
    email: string;
    phone?: string | null;
    role: Role;
    password?: string;
  },
  actor: { userId: string; role: string },
): Promise<{ id: string; temporaryPassword: string | null }> {
  const email = input.email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (existing) {
    throw errors.validation("Já existe um usuário com este e-mail.", {
      email: ["E-mail já cadastrado."],
    });
  }

  const role = await prisma.role.findUnique({
    where: { code: input.role },
    select: { id: true },
  });

  if (!role) throw errors.internal("Papel não configurado. Rode o seed.");

  const password = input.password ?? generatePassword();
  const passwordHash = await hashPassword(password);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name: input.name.trim(),
        email,
        phone: input.phone ?? null,
        passwordHash,
        status: "ACTIVE",
        mustChangePassword: true,
        roles: { create: { roleId: role.id, grantedBy: actor.userId } },
      },
      select: { id: true },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "user.admin_create",
      entity: "user",
      entityId: user.id,
      after: { email, name: input.name.trim(), role: input.role },
    });

    return user;
  });

  return {
    id: created.id,
    temporaryPassword: input.password ? null : password,
  };
}

export async function updateUser(
  userId: string,
  input: {
    name?: string;
    phone?: string | null;
    email?: string;
  },
  actor: { userId: string; role: string },
): Promise<void> {
  const current = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, phone: true },
  });

  if (!current) throw errors.notFound("Usuário não encontrado.");

  if (input.email && input.email.trim().toLowerCase() !== current.email) {
    const taken = await prisma.user.findUnique({
      where: { email: input.email.trim().toLowerCase() },
      select: { id: true },
    });
    if (taken) {
      throw errors.validation("Este e-mail já pertence a outro usuário.", {
        email: ["E-mail já cadastrado."],
      });
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.email !== undefined
          ? { email: input.email.trim().toLowerCase() }
          : {}),
      },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "user.admin_update",
      entity: "user",
      entityId: userId,
      before: { name: current.name, email: current.email, phone: current.phone },
      after: {
        name: input.name ?? current.name,
        email: input.email ?? current.email,
        phone: input.phone ?? current.phone,
      },
    });
  });
}

/** Ativa ou desativa a conta, revogando sessões ao desativar. */
export async function setUserStatus(
  userId: string,
  status: "ACTIVE" | "INACTIVE" | "SUSPENDED",
  actor: { userId: string; role: string },
): Promise<void> {
  if (userId === actor.userId) {
    throw errors.conflict("Você não pode alterar o status da própria conta.");
  }

  const current = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      status: true,
      roles: { select: { role: { select: { code: true } } } },
    },
  });

  if (!current) throw errors.notFound("Usuário não encontrado.");

  const isAdmin = current.roles.some((r) => r.role.code === "ADMIN");

  if (isAdmin && status !== "ACTIVE") {
    const admins = await countActiveAdmins();
    if (admins <= 1) {
      throw new AppError(
        "INVALID_STATE",
        "Este é o último administrador ativo. Promova outro antes de desativar.",
      );
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { status },
    });

    if (status !== "ACTIVE") {
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.user.update({
        where: { id: userId },
        data: { sessionVersion: { increment: 1 } },
      });
    }

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "user.status_change",
      entity: "user",
      entityId: userId,
      before: { status: current.status },
      after: { status },
    });
  });
}

/** Substitui os papéis do usuário, protegendo o último administrador. */
export async function setUserRoles(
  userId: string,
  roles: Role[],
  actor: { userId: string; role: string },
): Promise<void> {
  const unique = [...new Set(roles)];

  if (unique.length === 0) {
    throw errors.validation("O usuário precisa de ao menos um papel.");
  }

  if (userId === actor.userId && !unique.includes("ADMIN")) {
    throw errors.conflict("Você não pode remover seu próprio papel de administrador.");
  }

  const current = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      roles: { select: { role: { select: { code: true } } } },
    },
  });

  if (!current) throw errors.notFound("Usuário não encontrado.");

  const currentCodes = current.roles.map((r) => r.role.code);
  const losingAdmin = currentCodes.includes("ADMIN") && !unique.includes("ADMIN");

  if (losingAdmin) {
    const admins = await countActiveAdmins();
    if (admins <= 1) {
      throw new AppError(
        "INVALID_STATE",
        "Este é o último administrador. Promova outro antes de alterar este papel.",
      );
    }
  }

  const roleRows = await prisma.role.findMany({
    where: { code: { in: unique } },
    select: { id: true, code: true },
  });

  if (roleRows.length !== unique.length) {
    throw errors.validation("Papel inválido.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.userRole.deleteMany({ where: { userId } });
    await tx.userRole.createMany({
      data: roleRows.map((role) => ({
        userId,
        roleId: role.id,
        grantedBy: actor.userId,
      })),
    });

    // Permissões mudaram: invalida sessões para recarregar o contexto.
    await tx.user.update({
      where: { id: userId },
      data: { sessionVersion: { increment: 1 } },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "user.roles_change",
      entity: "user",
      entityId: userId,
      before: { roles: currentCodes },
      after: { roles: unique },
    });
  });
}

/** Gera nova senha temporária (uso administrativo, ex.: cliente esqueceu). */
export async function resetUserPassword(
  userId: string,
  actor: { userId: string; role: string },
): Promise<{ temporaryPassword: string }> {
  const current = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true },
  });

  if (!current) throw errors.notFound("Usuário não encontrado.");

  const password = generatePassword();
  const passwordHash = await hashPassword(password);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        mustChangePassword: true,
        sessionVersion: { increment: 1 },
      },
    });

    await tx.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "user.password_reset_by_admin",
      entity: "user",
      entityId: userId,
      after: { email: current.email },
    });
  });

  return { temporaryPassword: password };
}

// ─────────────────────────────────────────────────────────────────────────────
// Indicadores da plataforma
// ─────────────────────────────────────────────────────────────────────────────

export type PlatformOverview = {
  users: { total: number; active: number; admins: number; professionals: number };
  customers: number;
  appointments: { total: number; completed: number; upcoming: number };
  finance: { receivedCents: number; pendingCents: number };
  stock: { products: number; lowStock: number };
  audit: { last24h: number; errorEvents: number };
};

export async function getPlatformOverview(): Promise<PlatformOverview> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [
    totalUsers,
    activeUsers,
    admins,
    professionals,
    customers,
    totalAppointments,
    completedAppointments,
    upcomingAppointments,
    received,
    pending,
    products,
    lowStockProducts,
    auditLast24h,
  ] = await Promise.all([
    prisma.user.count({ where: { deletedAt: null } }),
    prisma.user.count({ where: { deletedAt: null, status: "ACTIVE" } }),
    prisma.user.count({
      where: { deletedAt: null, roles: { some: { role: { code: "ADMIN" } } } },
    }),
    prisma.user.count({
      where: {
        deletedAt: null,
        roles: { some: { role: { code: "PROFESSIONAL" } } },
      },
    }),
    prisma.customer.count({ where: { anonymizedAt: null } }),
    prisma.appointment.count(),
    prisma.appointment.count({ where: { status: "COMPLETED" } }),
    prisma.appointment.count({
      where: { status: { in: ["PENDING", "CONFIRMED", "IN_PROGRESS"] } },
    }),
    prisma.financialTransaction.aggregate({
      where: { type: "INCOME", status: "PAID" },
      _sum: { amountCents: true },
    }),
    prisma.financialTransaction.aggregate({
      where: { status: "PENDING" },
      _sum: { amountCents: true },
    }),
    prisma.product.count({ where: { deletedAt: null, isActive: true } }),
    prisma.product.count({
      where: {
        deletedAt: null,
        isActive: true,
        trackStock: true,
      },
    }),
    prisma.auditLog.count({ where: { createdAt: { gte: since } } }),
  ]);

  // Contagem de estoque baixo exige comparação de colunas; feito em memória.
  const stockRows = await prisma.product.findMany({
    where: { deletedAt: null, isActive: true, trackStock: true },
    select: { currentStock: true, minStock: true },
  });
  const lowStock = stockRows.filter(
    (row) => Number(row.currentStock) <= Number(row.minStock),
  ).length;

  return {
    users: {
      total: totalUsers,
      active: activeUsers,
      admins,
      professionals,
    },
    customers,
    appointments: {
      total: totalAppointments,
      completed: completedAppointments,
      upcoming: upcomingAppointments,
    },
    finance: {
      receivedCents: received._sum.amountCents ?? 0,
      pendingCents: pending._sum.amountCents ?? 0,
    },
    stock: { products, lowStock },
    audit: { last24h: auditLast24h, errorEvents: 0 },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Auditoria
// ─────────────────────────────────────────────────────────────────────────────

export type AuditRow = {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  ip: string | null;
  before: unknown;
  after: unknown;
  createdAt: string;
};

export async function listAuditLogs(params: {
  action?: string;
  entity?: string;
  actorId?: string;
  from?: string;
  to?: string;
  limit?: number;
}): Promise<AuditRow[]> {
  const rows = await prisma.auditLog.findMany({
    where: {
      ...(params.action ? { action: { contains: params.action } } : {}),
      ...(params.entity ? { entity: params.entity } : {}),
      ...(params.actorId ? { actorUserId: params.actorId } : {}),
      ...(params.from || params.to
        ? {
            createdAt: {
              ...(params.from ? { gte: new Date(`${params.from}T00:00:00-03:00`) } : {}),
              ...(params.to ? { lte: new Date(`${params.to}T23:59:59-03:00`) } : {}),
            },
          }
        : {}),
    },
    select: {
      id: true,
      action: true,
      entity: true,
      entityId: true,
      actorRole: true,
      ip: true,
      before: true,
      after: true,
      createdAt: true,
      actor: { select: { name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
    take: params.limit ?? 100,
  });

  return rows.map((row) => ({
    id: row.id.toString(),
    action: row.action,
    entity: row.entity,
    entityId: row.entityId,
    actorName: row.actor?.name ?? null,
    actorEmail: row.actor?.email ?? null,
    actorRole: row.actorRole,
    ip: row.ip,
    before: row.before,
    after: row.after,
    createdAt: row.createdAt.toISOString(),
  }));
}

/** Entidades disponíveis para o filtro da auditoria. */
export async function listAuditEntities(): Promise<string[]> {
  const rows = await prisma.auditLog.groupBy({
    by: ["entity"],
    _count: { _all: true },
    orderBy: { _count: { entity: "desc" } },
    take: 30,
  });
  return rows.map((row) => row.entity);
}
