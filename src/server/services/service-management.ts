import "server-only";

import { prisma } from "@/server/db/client";
import { AppError, errors } from "@/lib/errors";
import { writeAuditLog } from "@/server/audit/log";
import type {
  ServiceInput,
  ServiceUpdateInput,
} from "@/lib/validations/services";

/**
 * Gestão do catálogo de serviços.
 *
 * Regras de negócio:
 *  · Preço e duração são gravados em SNAPSHOT no agendamento. Alterar o
 *    catálogo nunca reescreve o passado nem um acordo já feito com o cliente.
 *  · Desativar (`isActive=false`) remove da vitrine imediatamente, mas mantém
 *    o serviço e todo o histórico.
 *  · Excluir (soft delete) só é permitido se não houver agendamento futuro
 *    ativo — evita cancelar a agenda de alguém por engano.
 *  · Toda alteração relevante gera auditoria com before/after.
 */

export type ServiceRow = {
  id: string;
  name: string;
  description: string | null;
  categoryId: string | null;
  categoryName: string | null;
  priceCents: number;
  durationMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  imageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
  autoConsumeStock: boolean;
  loyaltyPointsOverride: number | null;
  deletedAt: string | null;
  professionals: { id: string; displayName: string }[];
  consumption: { productId: string; productName: string; unit: string; quantity: number }[];
  futureAppointments: number;
};

const ACTIVE_APPOINTMENT_STATUSES = ["PENDING", "CONFIRMED", "IN_PROGRESS"] as const;

export async function listServicesForManagement(): Promise<ServiceRow[]> {
  const rows = await prisma.service.findMany({
    select: {
      id: true,
      name: true,
      description: true,
      categoryId: true,
      priceCents: true,
      durationMin: true,
      bufferBeforeMin: true,
      bufferAfterMin: true,
      imageUrl: true,
      sortOrder: true,
      isActive: true,
      autoConsumeStock: true,
      loyaltyPointsOverride: true,
      deletedAt: true,
      category: { select: { name: true } },
      professionals: {
        select: {
          professional: { select: { id: true, displayName: true } },
        },
      },
      consumption: {
        select: {
          productId: true,
          quantity: true,
          product: { select: { name: true, unit: true } },
        },
      },
    },
    orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
  });

  const now = new Date();

  // Conta agendamentos futuros ativos por serviço (em uma única consulta).
  const futureCounts = await prisma.appointmentItem.groupBy({
    by: ["serviceId"],
    where: {
      serviceId: { not: null },
      appointment: {
        status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
        startsAt: { gte: now },
      },
    },
    _count: { _all: true },
  });

  const countByService = new Map<string, number>();
  for (const item of futureCounts) {
    if (item.serviceId) countByService.set(item.serviceId, item._count._all);
  }

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    categoryId: row.categoryId,
    categoryName: row.category?.name ?? null,
    priceCents: row.priceCents,
    durationMin: row.durationMin,
    bufferBeforeMin: row.bufferBeforeMin,
    bufferAfterMin: row.bufferAfterMin,
    imageUrl: row.imageUrl,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    autoConsumeStock: row.autoConsumeStock,
    loyaltyPointsOverride: row.loyaltyPointsOverride,
    deletedAt: row.deletedAt?.toISOString() ?? null,
    professionals: row.professionals.map((p) => p.professional),
    consumption: row.consumption.map((c) => ({
      productId: c.productId,
      productName: c.product.name,
      unit: c.product.unit,
      quantity: Number(c.quantity),
    })),
    futureAppointments: countByService.get(row.id) ?? 0,
  }));
}

/** Categorias disponíveis para o formulário. */
export async function listServiceCategories(): Promise<
  { id: string; name: string }[]
> {
  return prisma.serviceCategory.findMany({
    where: { isActive: true },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

/** Produtos disponíveis para configurar consumo. */
export async function listProductsForConsumption(): Promise<
  { id: string; name: string; unit: string; currentStock: number }[]
> {
  const rows = await prisma.product.findMany({
    where: { isActive: true, deletedAt: null },
    select: { id: true, name: true, unit: true, currentStock: true },
    orderBy: { name: "asc" },
  });

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    unit: row.unit,
    currentStock: Number(row.currentStock),
  }));
}

export async function listProfessionalsForServices(): Promise<
  { id: string; displayName: string }[]
> {
  return prisma.professional.findMany({
    where: { isActive: true },
    select: { id: true, displayName: true },
    orderBy: { displayName: "asc" },
  });
}

async function assertValidReferences(
  professionalIds: string[],
  consumption: { productId: string }[],
): Promise<void> {
  if (professionalIds.length > 0) {
    const found = await prisma.professional.count({
      where: { id: { in: professionalIds }, isActive: true },
    });
    if (found !== professionalIds.length) {
      throw errors.validation("Profissional inválido ou inativo.", {
        professionalIds: ["Selecione apenas profissionais ativos."],
      });
    }
  }

  if (consumption.length > 0) {
    const ids = [...new Set(consumption.map((c) => c.productId))];
    if (ids.length !== consumption.length) {
      throw errors.validation("Produto repetido na configuração de consumo.", {
        consumption: ["Cada produto deve aparecer uma vez."],
      });
    }

    const found = await prisma.product.count({
      where: { id: { in: ids }, isActive: true, deletedAt: null },
    });
    if (found !== ids.length) {
      throw errors.validation("Produto inválido ou inativo.", {
        consumption: ["Selecione apenas produtos ativos."],
      });
    }
  }
}

export async function createService(
  input: ServiceInput,
  actor: { userId: string; role: string },
): Promise<{ id: string }> {
  await assertValidReferences(input.professionalIds, input.consumption);

  const created = await prisma.$transaction(async (tx) => {
    const service = await tx.service.create({
      data: {
        name: input.name,
        description: input.description ?? null,
        categoryId: input.categoryId ?? null,
        priceCents: input.priceCents,
        durationMin: input.durationMin,
        bufferBeforeMin: input.bufferBeforeMin ?? 0,
        bufferAfterMin: input.bufferAfterMin ?? 0,
        imageUrl: input.imageUrl ?? null,
        sortOrder: input.sortOrder ?? 0,
        isActive: input.isActive ?? true,
        autoConsumeStock: input.autoConsumeStock ?? false,
        loyaltyPointsOverride: input.loyaltyPointsOverride ?? null,
        professionals: {
          create: input.professionalIds.map((professionalId) => ({
            professionalId,
          })),
        },
        consumption: {
          create: input.consumption.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
        },
      },
      select: { id: true, name: true, priceCents: true, durationMin: true },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "service.create",
      entity: "service",
      entityId: service.id,
      after: {
        name: service.name,
        priceCents: service.priceCents,
        durationMin: service.durationMin,
      },
    });

    return service;
  });

  return { id: created.id };
}

export async function updateService(
  serviceId: string,
  input: ServiceUpdateInput,
  actor: { userId: string; role: string },
): Promise<void> {
  const current = await prisma.service.findUnique({
    where: { id: serviceId },
    select: {
      id: true,
      name: true,
      priceCents: true,
      durationMin: true,
      isActive: true,
      deletedAt: true,
    },
  });

  if (!current || current.deletedAt) {
    throw errors.notFound("Serviço não encontrado.");
  }

  if (input.professionalIds) {
    await assertValidReferences(input.professionalIds, input.consumption ?? []);
  } else if (input.consumption) {
    await assertValidReferences([], input.consumption);
  }

  // Captura antes da transação: estreita o tipo e evita acesso a `undefined`.
  const professionalIds = input.professionalIds;
  const consumption = input.consumption;

  await prisma.$transaction(async (tx) => {
    await tx.service.update({
      where: { id: serviceId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description ?? null }
          : {}),
        ...(input.categoryId !== undefined
          ? { categoryId: input.categoryId ?? null }
          : {}),
        ...(input.priceCents !== undefined ? { priceCents: input.priceCents } : {}),
        ...(input.durationMin !== undefined ? { durationMin: input.durationMin } : {}),
        ...(input.bufferBeforeMin !== undefined
          ? { bufferBeforeMin: input.bufferBeforeMin }
          : {}),
        ...(input.bufferAfterMin !== undefined
          ? { bufferAfterMin: input.bufferAfterMin }
          : {}),
        ...(input.imageUrl !== undefined
          ? { imageUrl: input.imageUrl ?? null }
          : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.autoConsumeStock !== undefined
          ? { autoConsumeStock: input.autoConsumeStock }
          : {}),
        ...(input.loyaltyPointsOverride !== undefined
          ? { loyaltyPointsOverride: input.loyaltyPointsOverride ?? null }
          : {}),
      },
    });

    // Profissionais: substitui o conjunto quando informado.
    if (professionalIds) {
      await tx.professionalService.deleteMany({ where: { serviceId } });
      if (professionalIds.length > 0) {
        await tx.professionalService.createMany({
          data: professionalIds.map((professionalId) => ({
            serviceId,
            professionalId,
          })),
        });
      }
    }

    // Consumo de estoque: substitui o conjunto quando informado.
    if (consumption) {
      await tx.serviceProductConsumption.deleteMany({ where: { serviceId } });
      if (consumption.length > 0) {
        await tx.serviceProductConsumption.createMany({
          data: consumption.map((item) => ({
            serviceId,
            productId: item.productId,
            quantity: item.quantity,
          })),
        });
      }
    }

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "service.update",
      entity: "service",
      entityId: serviceId,
      before: {
        name: current.name,
        priceCents: current.priceCents,
        durationMin: current.durationMin,
        isActive: current.isActive,
      },
      after: {
        name: input.name ?? current.name,
        priceCents: input.priceCents ?? current.priceCents,
        durationMin: input.durationMin ?? current.durationMin,
        isActive: input.isActive ?? current.isActive,
      },
    });
  });
}

/**
 * Remove o serviço do catálogo.
 *
 * Bloqueia se houver agendamento futuro ativo: excluir sumiria com o serviço
 * de compromissos já marcados. Nesse caso, orienta a desativar em vez de excluir.
 */
export async function deleteService(
  serviceId: string,
  actor: { userId: string; role: string },
): Promise<{ deactivatedInstead: boolean }> {
  const service = await prisma.service.findUnique({
    where: { id: serviceId },
    select: { id: true, name: true, deletedAt: true },
  });

  if (!service || service.deletedAt) {
    throw errors.notFound("Serviço não encontrado.");
  }

  const futureAppointments = await prisma.appointment.count({
    where: {
      status: { in: [...ACTIVE_APPOINTMENT_STATUSES] },
      startsAt: { gte: new Date() },
      items: { some: { serviceId } },
    },
  });

  if (futureAppointments > 0) {
    throw new AppError(
      "INVALID_STATE",
      `Existem ${futureAppointments} agendamento(s) futuro(s) com este serviço. ` +
        "Desative o serviço para manter a agenda intacta.",
    );
  }

  const historicalAppointments = await prisma.appointmentItem.count({
    where: { serviceId },
  });

  await prisma.$transaction(async (tx) => {
    if (historicalAppointments > 0) {
      // Já foi usado: apenas desativa (preserva o vínculo histórico).
      await tx.service.update({
        where: { id: serviceId },
        data: { isActive: false },
      });
    } else {
      // Nunca usado: soft delete real.
      await tx.service.update({
        where: { id: serviceId },
        data: { isActive: false, deletedAt: new Date() },
      });
      await tx.professionalService.deleteMany({ where: { serviceId } });
    }

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "service.delete",
      entity: "service",
      entityId: serviceId,
      before: { name: service.name, isActive: true },
      after: {
        isActive: false,
        hardDeleted: historicalAppointments === 0,
      },
    });
  });

  return { deactivatedInstead: historicalAppointments > 0 };
}
