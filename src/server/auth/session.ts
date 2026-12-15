import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { prisma } from "@/server/db/client";
import { getEnv } from "@/lib/env";
import { hashToken } from "./tokens";

/**
 * Gerenciamento de sessão via cookie HttpOnly.
 *
 * Modelo: token opaco no cookie; SHA-256 do token na tabela `sessions`.
 * Isso permite revogação imediata (logout, troca de senha, desativação).
 *
 * Cookie `__Host-` exige Secure + Path=/ e proíbe Domain — o navegador garante
 * que ele não será enviado a subdomínios. Em desenvolvimento (http) usamos um
 * nome sem o prefixo, porque `__Host-` exige HTTPS.
 */

const SESSION_COOKIE_PROD = "__Host-bm_session";
const SESSION_COOKIE_DEV = "bm_session";

/** 30 dias de validade absoluta. */
const ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Inatividade: 12h para staff, 7 dias para cliente. */
const STAFF_IDLE_TTL_MS = 12 * 60 * 60 * 1000;
const CLIENT_IDLE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function isProduction(): boolean {
  return getEnv().NODE_ENV === "production";
}

function cookieName(): string {
  return isProduction() ? SESSION_COOKIE_PROD : SESSION_COOKIE_DEV;
}

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: string;
  roles: string[];
  customerId: string | null;
  professionalId: string | null;
  mustChangePassword: boolean;
};

export type AuthContext = {
  sessionId: string;
  user: SessionUser;
};

export type CreateSessionOptions = {
  userId: string;
  isStaff: boolean;
  rememberMe?: boolean;
  ip?: string | null;
  userAgent?: string | null;
};

/** Cria a sessão no banco e define o cookie. Retorna o token (para testes). */
export async function createSession(
  options: CreateSessionOptions,
): Promise<string> {
  const { generateOpaqueToken } = await import("./tokens");
  const token = generateOpaqueToken();
  const now = new Date();

  const absoluteExpiry = new Date(now.getTime() + ABSOLUTE_TTL_MS);
  const baseIdle = options.isStaff ? STAFF_IDLE_TTL_MS : CLIENT_IDLE_TTL_MS;
  // "Lembrar de mim" só estende clientes; staff mantém janela curta.
  const idleTtl =
    options.isStaff
      ? baseIdle
      : options.rememberMe
        ? CLIENT_IDLE_TTL_MS
        : 24 * 60 * 60 * 1000;

  const idleExpiry = new Date(now.getTime() + idleTtl);
  const expiresAt = idleExpiry < absoluteExpiry ? idleExpiry : absoluteExpiry;

  await prisma.session.create({
    data: {
      userId: options.userId,
      tokenHash: hashToken(token),
      expiresAt,
      idleExpiresAt: idleExpiry,
      ip: options.ip ?? null,
      userAgent: options.userAgent?.slice(0, 400) ?? null,
    },
  });

  const store = await cookies();
  store.set(cookieName(), token, {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });

  return token;
}

/**
 * Lê e valida a sessão atual.
 * Retorna `null` se ausente, revogada, expirada ou se o usuário estiver inativo.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const store = await cookies();
  const token = store.get(cookieName())?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      id: true,
      expiresAt: true,
      idleExpiresAt: true,
      revokedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          status: true,
          mustChangePassword: true,
          sessionVersion: true,
          deletedAt: true,
          roles: { select: { role: { select: { code: true } } } },
          customer: { select: { id: true } },
          professional: { select: { id: true } },
        },
      },
    },
  });

  if (!session) return null;
  if (session.revokedAt) return null;

  const now = Date.now();
  if (session.expiresAt.getTime() <= now) return null;
  if (session.idleExpiresAt.getTime() <= now) return null;

  const user = session.user;
  if (user.deletedAt || user.status !== "ACTIVE") return null;

  const roles = user.roles.map((r) => r.role.code);

  // Estende a janela de inatividade (deslizante), sem tocar na absoluta.
  // Qualquer papel operacional recebe a janela curta de inatividade.
  const isStaff = roles.some((role) =>
    ["PROFESSIONAL", "BARBER", "RECEPTIONIST", "ADMIN"].includes(role),
  );
  const idleTtl = isStaff ? STAFF_IDLE_TTL_MS : CLIENT_IDLE_TTL_MS;
  const newIdle = new Date(now + idleTtl);
  const nextExpiry = newIdle < session.expiresAt ? newIdle : session.expiresAt;

  // Só escreve se a extensão for relevante (> 1 min), evitando write por request.
  if (newIdle.getTime() - session.idleExpiresAt.getTime() > 60_000) {
    await prisma.session.update({
      where: { id: session.id },
      data: { idleExpiresAt: newIdle, expiresAt: nextExpiry },
    });
  }

  return {
    sessionId: session.id,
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
  };
});

/** Revoga a sessão atual no banco e remove o cookie. */
export async function destroyCurrentSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(cookieName())?.value;

  if (token) {
    await prisma.session.updateMany({
      where: { tokenHash: hashToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  store.delete(cookieName());
}

/** Revoga TODAS as sessões de um usuário (troca de senha, desativação). */
export async function revokeAllSessions(userId: string): Promise<void> {
  await prisma.$transaction([
    prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
    // Invalida qualquer token em circulação que carregue a versão antiga.
    prisma.user.update({
      where: { id: userId },
      data: { sessionVersion: { increment: 1 } },
    }),
  ]);
}

/** Limpa sessões expiradas. Pode rodar periodicamente (cron). */
export async function purgeExpiredSessions(): Promise<number> {
  const result = await prisma.session.deleteMany({
    where: {
      OR: [
        { expiresAt: { lt: new Date() } },
        { idleExpiresAt: { lt: new Date() } },
      ],
    },
  });
  return result.count;
}
