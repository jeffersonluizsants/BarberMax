import "server-only";

import { prisma } from "@/server/db/client";
import { errors } from "@/lib/errors";
import { writeAuditLog } from "@/server/audit/log";
import type {
  CustomerCreateInput,
  CustomerUpdateInput,
} from "@/lib/validations/customers";
import type { AppointmentStatus } from "@/generated/prisma/client";

/**
 * Gestão de clientes.
 *
 * O cliente existe independentemente de ter conta de login: quem agenda por
 * telefone/WhatsApp é cadastrado pelo staff. `userId` só é preenchido quando a
 * pessoa também tem acesso à área do cliente.
 *
 * Dados pessoais seguem a LGPD: a listagem expõe o mínimo necessário e toda
 * alteração é auditada.
 */

export type CustomerRow = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  hasAccount: boolean;
  totalAppointments: number;
  lastVisitAt: string | null;
  createdAt: string;
};

export type CustomerDetail = CustomerRow & {
  birthDate: string | null;
  notes: string | null;
  lgpdConsentAt: string | null;
  appointments: {
    id: string;
    code: string;
    status: AppointmentStatus;
    startsAt: string;
    serviceName: string;
    professionalName: string;
    priceCents: number;
  }[];
};

/** Normaliza a busca para comparar telefone sem máscara. */
function normalizePhoneDigits(value: string): string {
  return value.replace(/\D/g, "");
}

export async function searchCustomers(params: {
  query?: string;
  limit?: number;
}): Promise<CustomerRow[]> {
  const limit = params.limit ?? 20;
  const query = params.query?.trim() ?? "";

  const where = query
    ? {
        OR: [
          { name: { contains: query, mode: "insensitive" as const } },
          { email: { contains: query, mode: "insensitive" as const } },
          // Telefone: compara apenas dígitos.
          { phone: { contains: normalizePhoneDigits(query) || query } },
        ],
      }
    : {};

  const rows = await prisma.customer.findMany({
    where: { ...where, anonymizedAt: null },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      createdAt: true,
      userId: true,
      appointments: {
        select: { startsAt: true, status: true },
        orderBy: { startsAt: "desc" },
      },
    },
    orderBy: [{ name: "asc" }],
    take: limit,
  });

  return rows.map((row) => {
    const completed = row.appointments.filter((a) => a.status === "COMPLETED");
    return {
      id: row.id,
      name: row.name,
      phone: row.phone,
      email: row.email,
      hasAccount: row.userId !== null,
      totalAppointments: row.appointments.length,
      lastVisitAt: completed[0]?.startsAt.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  });
}

export async function getCustomerDetail(
  customerId: string,
): Promise<CustomerDetail> {
  const row = await prisma.customer.findUnique({
    where: { id: customerId },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      birthDate: true,
      notes: true,
      lgpdConsentAt: true,
      anonymizedAt: true,
      createdAt: true,
      userId: true,
      appointments: {
        select: {
          id: true,
          code: true,
          status: true,
          startsAt: true,
          priceCents: true,
          professional: { select: { displayName: true } },
          items: { select: { nameSnapshot: true } },
        },
        orderBy: { startsAt: "desc" },
        take: 50,
      },
    },
  });

  if (!row) throw errors.notFound("Cliente não encontrado.");

  const completed = row.appointments.filter((a) => a.status === "COMPLETED");

  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    hasAccount: row.userId !== null,
    totalAppointments: row.appointments.length,
    lastVisitAt: completed[0]?.startsAt.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    birthDate: row.birthDate?.toISOString().slice(0, 10) ?? null,
    notes: row.notes,
    lgpdConsentAt: row.lgpdConsentAt?.toISOString() ?? null,
    appointments: row.appointments.map((a) => ({
      id: a.id,
      code: a.code,
      status: a.status,
      startsAt: a.startsAt.toISOString(),
      serviceName: a.items[0]?.nameSnapshot ?? "Serviço",
      professionalName: a.professional.displayName,
      priceCents: a.priceCents,
    })),
  };
}

export async function createCustomer(
  input: CustomerCreateInput,
  actor: { userId: string; role: string },
): Promise<{ id: string }> {
  const existing = await prisma.customer.findUnique({
    where: { phone: input.phone },
    select: { id: true, name: true },
  });

  if (existing) {
    throw errors.validation("Já existe um cliente com este telefone.", {
      phone: [`Cadastro existente: ${existing.name}.`],
    });
  }

  const created = await prisma.$transaction(async (tx) => {
    const customer = await tx.customer.create({
      data: {
        name: input.name,
        phone: input.phone,
        email: input.email ?? null,
        birthDate: input.birthDate ? new Date(input.birthDate) : null,
        notes: input.notes ?? null,
        lgpdConsentAt: new Date(),
      },
      select: { id: true, name: true },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "customer.create",
      entity: "customer",
      entityId: customer.id,
      after: { name: customer.name },
    });

    return customer;
  });

  return { id: created.id };
}

export async function updateCustomer(
  customerId: string,
  input: CustomerUpdateInput,
  actor: { userId: string; role: string },
): Promise<void> {
  const current = await prisma.customer.findUnique({
    where: { id: customerId },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      anonymizedAt: true,
    },
  });

  if (!current) throw errors.notFound("Cliente não encontrado.");

  if (current.anonymizedAt) {
    throw errors.conflict(
      "Este cadastro foi anonimizado por solicitação de exclusão e não pode ser editado.",
    );
  }

  if (input.phone && input.phone !== current.phone) {
    const phoneTaken = await prisma.customer.findUnique({
      where: { phone: input.phone },
      select: { id: true },
    });
    if (phoneTaken && phoneTaken.id !== customerId) {
      throw errors.validation("Este telefone já pertence a outro cliente.", {
        phone: ["Telefone já cadastrado."],
      });
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.customer.update({
      where: { id: customerId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.email !== undefined ? { email: input.email ?? null } : {}),
        ...(input.birthDate !== undefined
          ? { birthDate: input.birthDate ? new Date(input.birthDate) : null }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes ?? null } : {}),
      },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "customer.update",
      entity: "customer",
      entityId: customerId,
      before: {
        name: current.name,
        phone: current.phone,
        email: current.email,
      },
      after: {
        name: input.name ?? current.name,
        phone: input.phone ?? current.phone,
        email: input.email ?? current.email,
      },
    });
  });
}

/**
 * Anonimização (LGPD, art. 18).
 *
 * Remove os dados pessoais, preservando os registros financeiros exigidos por
 * lei (valores, datas, vínculos). Não é exclusão física: o histórico contábil
 * precisa sobreviver.
 */
export async function anonymizeCustomer(
  customerId: string,
  actor: { userId: string; role: string },
): Promise<void> {
  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    select: { id: true, name: true, anonymizedAt: true, userId: true },
  });

  if (!customer) throw errors.notFound("Cliente não encontrado.");

  if (customer.anonymizedAt) {
    throw errors.conflict("Este cliente já foi anonimizado.");
  }

  const anonymousName = `Cliente anonimizado ${customerId.slice(0, 8)}`;
  // Telefone único e não reversível, mantendo a constraint UNIQUE.
  const anonymousPhone = `anon-${customerId.replace(/-/g, "").slice(0, 12)}`;

  await prisma.$transaction(async (tx) => {
    await tx.customer.update({
      where: { id: customerId },
      data: {
        name: anonymousName,
        phone: anonymousPhone,
        email: null,
        birthDate: null,
        notes: null,
        anonymizedAt: new Date(),
      },
    });

    if (customer.userId) {
      // Conta de login também perde os dados pessoais e é desativada.
      await tx.user.update({
        where: { id: customer.userId },
        data: {
          name: anonymousName,
          phone: null,
          status: "INACTIVE",
          deletedAt: new Date(),
        },
      });

      await tx.session.updateMany({
        where: { userId: customer.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "customer.anonymize",
      entity: "customer",
      entityId: customerId,
      before: { name: customer.name },
      after: { anonymized: true },
    });
  });
}
