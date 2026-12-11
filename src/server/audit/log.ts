import "server-only";

import { headers } from "next/headers";
import { prisma } from "@/server/db/client";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Auditoria.
 *
 * Regra: o log é gravado na MESMA transação da mutação. Se a mutação falhar,
 * o log não existe. Se o log falhar, a mutação é revertida — nunca temos
 * registro sem mudança nem mudança sem registro.
 *
 * Nada de senha, hash ou token entra em `before`/`after`.
 */

const BLOCKED_FIELDS = new Set([
  "passwordHash",
  "password_hash",
  "tokenHash",
  "token_hash",
  "password",
  "currentPassword",
  "newPassword",
]);

export type AuditInput = {
  actorUserId: string | null;
  actorRole?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  requestId?: string | null;
};

type TransactionClient = Prisma.TransactionClient;

function sanitize(
  data: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!data) return null;

  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (BLOCKED_FIELDS.has(key)) continue;
    // Evita payloads gigantes em jsonb.
    if (value instanceof Date) {
      clean[key] = value.toISOString();
    } else if (typeof value === "bigint") {
      clean[key] = value.toString();
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

/** Calcula apenas os campos que mudaram (diff enxuto e legível). */
export function diff(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): { before: Record<string, unknown>; after: Record<string, unknown> } | null {
  const changedBefore: Record<string, unknown> = {};
  const changedAfter: Record<string, unknown> = {};
  let hasChanges = false;

  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);

  for (const key of keys) {
    const a = before[key];
    const b = after[key];
    const same =
      a instanceof Date && b instanceof Date
        ? a.getTime() === b.getTime()
        : a === b;

    if (!same) {
      changedBefore[key] = a;
      changedAfter[key] = b;
      hasChanges = true;
    }
  }

  return hasChanges ? { before: changedBefore, after: changedAfter } : null;
}

/** Grava o log. Deve ser chamado dentro de uma transação. */
export async function writeAuditLog(
  tx: TransactionClient,
  input: AuditInput,
): Promise<void> {
  let ip: string | null = null;
  let userAgent: string | null = null;

  try {
    const headerStore = await headers();
    ip =
      headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      headerStore.get("x-real-ip") ??
      null;
    userAgent = headerStore.get("user-agent")?.slice(0, 400) ?? null;
  } catch {
    // Fora de contexto de requisição (script, seed): sem IP.
  }

  await tx.auditLog.create({
    data: {
      actorUserId: input.actorUserId,
      actorRole: input.actorRole ?? null,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId ?? null,
      before: sanitize(input.before) as Prisma.InputJsonValue | undefined,
      after: sanitize(input.after) as Prisma.InputJsonValue | undefined,
      ip,
      userAgent,
      requestId: input.requestId ?? null,
    },
  });
}
