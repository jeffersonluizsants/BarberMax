import "server-only";

import { prisma } from "@/server/db/client";
import { AppError, errors } from "@/lib/errors";
import { writeAuditLog } from "@/server/audit/log";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Programa de fidelidade.
 *
 * Princípios:
 *  · O ledger `loyalty_transactions` é a verdade; o cache em `customers` é
 *    atualizado na MESMA transação do lançamento.
 *  · `UNIQUE(source_type, source_id, kind)` impede creditar/estornar o mesmo
 *    fato duas vezes, mesmo com cliques simultâneos.
 *  · Selo usa `UNIQUE(appointment_id)`; prêmio usa `UNIQUE(customer, cycle)`.
 *  · Resgate debita com `UPDATE ... WHERE loyalty_points >= custo` e falha
 *    inteiro se o saldo não bastar.
 *  · Nada é apagado: cancelamentos viram REVERSAL com motivo.
 */

export type LoyaltyProgramView = {
  isActive: boolean;
  pointsPerService: number;
  productPointsPerTenReais: number;
  subscriptionServicePoints: number;
  stampGoal: number;
  stampRewardLabel: string;
  stampRewardServiceId: string | null;
  stampRewardServiceName: string | null;
};

export type LoyaltyTransactionRow = {
  id: string;
  kind: string;
  points: number;
  sourceType: string;
  sourceId: string | null;
  description: string | null;
  actorName: string | null;
  createdAt: string;
};

export type LoyaltyRewardRow = {
  id: string;
  name: string;
  description: string | null;
  costPoints: number;
  kind: string;
  valueCents: number | null;
  serviceId: string | null;
  productId: string | null;
  isActive: boolean;
  sortOrder: number;
  redemptionCount: number;
};

export type RedemptionRow = {
  id: string;
  code: string;
  rewardName: string;
  pointsCost: number;
  status: string;
  requestedAt: string;
  deliveredAt: string | null;
  canceledAt: string | null;
  cancelReason: string | null;
};

export type StampRewardRow = {
  id: string;
  cycleNumber: number;
  label: string;
  status: string;
  issuedAt: string;
  usedAt: string | null;
};

export type WalletView = {
  customerId: string;
  balance: number;
  earned: number;
  redeemed: number;
  program: LoyaltyProgramView;
  transactions: LoyaltyTransactionRow[];
  redemptions: RedemptionRow[];
  rewards: LoyaltyRewardRow[];
  stampsInCycle: number;
  stampGoal: number;
  currentCycle: number;
  stampRewards: StampRewardRow[];
  nextReward: { name: string; costPoints: number; missing: number } | null;
};

export type LoyaltyCustomerRow = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  points: number;
  earned: number;
  redeemed: number;
  stampsInCycle: number;
  stampGoal: number;
  availableStampRewards: number;
  pendingRedemptions: number;
  lastVisitAt: string | null;
};

type DbClient = Prisma.TransactionClient | typeof prisma;

// ─────────────────────────────────────────────────────────────────────────────
// Programa
// ─────────────────────────────────────────────────────────────────────────────

const DEFAULT_PROGRAM = {
  isActive: true,
  pointsPerService: 10,
  productPointsPerTenReais: 1,
  subscriptionServicePoints: 0,
  stampGoal: 10,
  stampRewardLabel: "Corte grátis",
  stampRewardServiceId: null,
};

async function getProgramRow(db: DbClient) {
  const row = await db.loyaltyProgram.findUnique({
    where: { id: "1" },
    select: {
      isActive: true,
      pointsPerService: true,
      productPointsPerTenReais: true,
      subscriptionServicePoints: true,
      stampGoal: true,
      stampRewardLabel: true,
      stampRewardServiceId: true,
      stampRewardService: { select: { name: true } },
    },
  });

  if (row) {
    return {
      ...row,
      stampRewardServiceName: row.stampRewardService?.name ?? null,
    };
  }

  return { ...DEFAULT_PROGRAM, stampRewardServiceName: null };
}

export async function getLoyaltyProgram(): Promise<LoyaltyProgramView> {
  const program = await getProgramRow(prisma);
  const { stampRewardServiceName, ...rest } = program;
  return { ...rest, stampRewardServiceName };
}

export async function updateLoyaltyProgram(
  input: {
    isActive?: boolean;
    pointsPerService?: number;
    productPointsPerTenReais?: number;
    subscriptionServicePoints?: number;
    stampGoal?: number;
    stampRewardLabel?: string;
    stampRewardServiceId?: string | null;
  },
  actor: { userId: string; role: string },
): Promise<void> {
  if (input.stampRewardServiceId) {
    const service = await prisma.service.findUnique({
      where: { id: input.stampRewardServiceId },
      select: { id: true },
    });
    if (!service) throw errors.notFound("Serviço do benefício não encontrado.");
  }

  const before = await getProgramRow(prisma);

  await prisma.$transaction(async (tx) => {
    await tx.loyaltyProgram.upsert({
      where: { id: "1" },
      update: {
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.pointsPerService !== undefined
          ? { pointsPerService: input.pointsPerService }
          : {}),
        ...(input.productPointsPerTenReais !== undefined
          ? { productPointsPerTenReais: input.productPointsPerTenReais }
          : {}),
        ...(input.subscriptionServicePoints !== undefined
          ? { subscriptionServicePoints: input.subscriptionServicePoints }
          : {}),
        ...(input.stampGoal !== undefined ? { stampGoal: input.stampGoal } : {}),
        ...(input.stampRewardLabel !== undefined
          ? { stampRewardLabel: input.stampRewardLabel }
          : {}),
        ...(input.stampRewardServiceId !== undefined
          ? { stampRewardServiceId: input.stampRewardServiceId }
          : {}),
      },
      create: {
        id: "1",
        ...DEFAULT_PROGRAM,
        ...input,
      },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "loyalty.program.update",
      entity: "loyalty_program",
      entityId: "1",
      before: {
        pointsPerService: before.pointsPerService,
        productPointsPerTenReais: before.productPointsPerTenReais,
        stampGoal: before.stampGoal,
        isActive: before.isActive,
      },
      after: input as Record<string, unknown>,
    });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Catálogo de recompensas
// ─────────────────────────────────────────────────────────────────────────────

function toRewardRow(row: {
  id: string;
  name: string;
  description: string | null;
  costPoints: number;
  kind: string;
  valueCents: number | null;
  serviceId: string | null;
  productId: string | null;
  isActive: boolean;
  sortOrder: number;
  _count: { redemptions: number };
}): LoyaltyRewardRow {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    costPoints: row.costPoints,
    kind: row.kind,
    valueCents: row.valueCents,
    serviceId: row.serviceId,
    productId: row.productId,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    redemptionCount: row._count.redemptions,
  };
}

export async function listLoyaltyRewards(options?: {
  includeInactive?: boolean;
}): Promise<LoyaltyRewardRow[]> {
  const rows = await prisma.loyaltyReward.findMany({
    where: {
      deletedAt: null,
      ...(options?.includeInactive ? {} : { isActive: true }),
    },
    select: {
      id: true,
      name: true,
      description: true,
      costPoints: true,
      kind: true,
      valueCents: true,
      serviceId: true,
      productId: true,
      isActive: true,
      sortOrder: true,
      _count: { select: { redemptions: true } },
    },
    orderBy: [{ sortOrder: "asc" }, { costPoints: "asc" }, { name: "asc" }],
  });

  return rows.map(toRewardRow);
}

export async function createLoyaltyReward(
  input: {
    name: string;
    description?: string | null;
    costPoints: number;
    kind?: string;
    valueCents?: number | null;
    serviceId?: string | null;
    productId?: string | null;
    isActive?: boolean;
    sortOrder?: number;
  },
  actor: { userId: string; role: string },
): Promise<{ id: string }> {
  const created = await prisma.$transaction(async (tx) => {
    const reward = await tx.loyaltyReward.create({
      data: {
        name: input.name,
        description: input.description ?? null,
        costPoints: input.costPoints,
        kind: (input.kind ?? "CUSTOM") as never,
        valueCents: input.valueCents ?? null,
        serviceId: input.serviceId ?? null,
        productId: input.productId ?? null,
        isActive: input.isActive ?? true,
        sortOrder: input.sortOrder ?? 0,
      },
      select: { id: true },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "loyalty.reward.create",
      entity: "loyalty_reward",
      entityId: reward.id,
      after: {
        name: input.name,
        costPoints: input.costPoints,
        kind: input.kind ?? "CUSTOM",
      },
    });

    return reward;
  });

  return { id: created.id };
}

export async function updateLoyaltyReward(
  rewardId: string,
  input: {
    name?: string;
    description?: string | null;
    costPoints?: number;
    kind?: string;
    valueCents?: number | null;
    serviceId?: string | null;
    productId?: string | null;
    isActive?: boolean;
    sortOrder?: number;
  },
  actor: { userId: string; role: string },
): Promise<void> {
  const current = await prisma.loyaltyReward.findUnique({
    where: { id: rewardId },
    select: {
      id: true,
      name: true,
      costPoints: true,
      isActive: true,
      deletedAt: true,
    },
  });

  if (!current || current.deletedAt) {
    throw errors.notFound("Recompensa não encontrada.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.loyaltyReward.update({
      where: { id: rewardId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.costPoints !== undefined ? { costPoints: input.costPoints } : {}),
        ...(input.kind !== undefined ? { kind: input.kind as never } : {}),
        ...(input.valueCents !== undefined ? { valueCents: input.valueCents } : {}),
        ...(input.serviceId !== undefined ? { serviceId: input.serviceId } : {}),
        ...(input.productId !== undefined ? { productId: input.productId } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "loyalty.reward.update",
      entity: "loyalty_reward",
      entityId: rewardId,
      before: {
        name: current.name,
        costPoints: current.costPoints,
        isActive: current.isActive,
      },
      after: input as Record<string, unknown>,
    });
  });
}

/** Soft delete: resgates antigos precisam continuar legíveis. */
export async function deleteLoyaltyReward(
  rewardId: string,
  actor: { userId: string; role: string },
): Promise<void> {
  const current = await prisma.loyaltyReward.findUnique({
    where: { id: rewardId },
    select: { id: true, name: true, deletedAt: true },
  });

  if (!current || current.deletedAt) {
    throw errors.notFound("Recompensa não encontrada.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.loyaltyReward.update({
      where: { id: rewardId },
      data: { isActive: false, deletedAt: new Date() },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "loyalty.reward.delete",
      entity: "loyalty_reward",
      entityId: rewardId,
      before: { name: current.name },
      after: { deletedAt: new Date().toISOString() },
    });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Concessão e reversão de pontos/selos (chamadas dentro de transações)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Credita pontos e selo de um atendimento concluído E pago.
 * Idempotente: pode ser chamada na conclusão e na baixa do pagamento.
 */
export async function awardAppointmentLoyalty(
  tx: Prisma.TransactionClient,
  params: { appointmentId: string; actorUserId: string | null },
): Promise<{
  points: number;
  stampIssued: boolean;
  rewardIssued: boolean;
  skipped: string | null;
}> {
  const appointment = await tx.appointment.findUnique({
    where: { id: params.appointmentId },
    select: {
      id: true,
      code: true,
      status: true,
      customerId: true,
      customer: { select: { name: true } },
      usedStampRewardId: true,
      coveredBySubscriptionId: true,
      items: { select: { serviceId: true, nameSnapshot: true }, take: 1 },
      payments: {
        where: { status: "PAID" },
        select: { amountCents: true },
        take: 1,
      },
    },
  });

  if (!appointment) return { points: 0, stampIssued: false, rewardIssued: false, skipped: "NOT_FOUND" };
  if (appointment.status !== "COMPLETED") {
    return { points: 0, stampIssued: false, rewardIssued: false, skipped: "NOT_COMPLETED" };
  }
  // Benefício do cartão: atendimento gratuito não gera novos pontos/selos.
  if (appointment.usedStampRewardId) {
    return { points: 0, stampIssued: false, rewardIssued: false, skipped: "STAMP_REWARD" };
  }

  const paidCents = appointment.payments[0]?.amountCents ?? 0;
  const isSubscription = Boolean(appointment.coveredBySubscriptionId);
  if (!isSubscription && paidCents <= 0) {
    return { points: 0, stampIssued: false, rewardIssued: false, skipped: "NOT_PAID" };
  }

  const program = await getProgramRow(tx);
  if (!program.isActive) {
    return { points: 0, stampIssued: false, rewardIssued: false, skipped: "PROGRAM_INACTIVE" };
  }

  const serviceId = appointment.items[0]?.serviceId ?? null;
  const service = serviceId
    ? await tx.service.findUnique({
        where: { id: serviceId },
        select: { loyaltyPointsOverride: true },
      })
    : null;

  // Serviço coberto pela assinatura usa a pontuação específica do programa.
  const points = isSubscription
    ? program.subscriptionServicePoints
    : (service?.loyaltyPointsOverride ?? program.pointsPerService);

  let credited = 0;
  if (points > 0) {
    const created = await tx.loyaltyTransaction.createMany({
      data: [
        {
          customerId: appointment.customerId,
          kind: "EARN",
          points,
          sourceType: "APPOINTMENT",
          sourceId: appointment.id,
          description: `Atendimento ${appointment.code}`,
          createdById: params.actorUserId,
        },
      ],
      skipDuplicates: true,
    });

    if (created.count > 0) {
      credited = points;
      await tx.customer.update({
        where: { id: appointment.customerId },
        data: {
          loyaltyPoints: { increment: points },
          loyaltyPointsEarned: { increment: points },
        },
      });
    }
  }

  // ── Selo ───────────────────────────────────────────────────────────────────
  // Serviço de assinatura não preenche o cartão: evita recompensa duplicada.
  let stampIssued = false;
  let rewardIssued = false;

  if (!isSubscription) {
    const rewardCount = await tx.stampReward.count({
      where: { customerId: appointment.customerId },
    });
    const cycleNumber = rewardCount + 1;

    const stamp = await tx.serviceStamp.createMany({
      data: [
        {
          customerId: appointment.customerId,
          appointmentId: appointment.id,
          cycleNumber,
        },
      ],
      skipDuplicates: true,
    });

    stampIssued = stamp.count > 0;

    if (stampIssued) {
      const stampsInCycle = await tx.serviceStamp.count({
        where: { customerId: appointment.customerId, cycleNumber },
      });

      if (stampsInCycle >= program.stampGoal) {
        const reward = await tx.stampReward.createMany({
          data: [
            {
              customerId: appointment.customerId,
              cycleNumber,
              label: program.stampRewardLabel,
            },
          ],
          skipDuplicates: true,
        });
        rewardIssued = reward.count > 0;
      }
    }
  }

  return { points: credited, stampIssued, rewardIssued, skipped: null };
}

/**
 * Estorna pontos e selo de um atendimento (cancelamento da receita).
 * Bloqueia se o prêmio do ciclo já foi utilizado — exige ajuste manual.
 */
export async function reverseAppointmentLoyalty(
  tx: Prisma.TransactionClient,
  params: { appointmentId: string; actorUserId: string | null; reason?: string | null },
): Promise<{ reversedPoints: number }> {
  const earn = await tx.loyaltyTransaction.findFirst({
    where: {
      sourceType: "APPOINTMENT",
      sourceId: params.appointmentId,
      kind: "EARN",
    },
    select: { id: true, customerId: true, points: true },
  });

  if (!earn) return { reversedPoints: 0 };

  const already = await tx.loyaltyTransaction.findFirst({
    where: {
      sourceType: "APPOINTMENT",
      sourceId: params.appointmentId,
      kind: "REVERSAL",
    },
    select: { id: true },
  });
  if (already) return { reversedPoints: 0 };

  const stamp = await tx.serviceStamp.findUnique({
    where: { appointmentId: params.appointmentId },
    select: { id: true, customerId: true, cycleNumber: true },
  });

  if (stamp) {
    const reward = await tx.stampReward.findUnique({
      where: {
        customerId_cycleNumber: {
          customerId: stamp.customerId,
          cycleNumber: stamp.cycleNumber,
        },
      },
      select: { id: true, status: true },
    });

    if (reward?.status === "USED") {
      throw new AppError(
        "INVALID_STATE",
        "O benefício deste ciclo já foi utilizado. O estorno dos pontos exige ajuste manual.",
      );
    }
  }

  const customer = await tx.customer.findUnique({
    where: { id: earn.customerId },
    select: { loyaltyPoints: true },
  });

  if (!customer || customer.loyaltyPoints < earn.points) {
    throw new AppError(
      "INVALID_STATE",
      "O cliente já utilizou parte dos pontos. O estorno exige ajuste manual.",
    );
  }

  await tx.loyaltyTransaction.create({
    data: {
      customerId: earn.customerId,
      kind: "REVERSAL",
      points: -earn.points,
      sourceType: "APPOINTMENT",
      sourceId: params.appointmentId,
      description: params.reason ?? "Estorno de atendimento",
      createdById: params.actorUserId,
    },
  });

  await tx.customer.update({
    where: { id: earn.customerId },
    data: {
      loyaltyPoints: { decrement: earn.points },
      loyaltyPointsEarned: { decrement: earn.points },
    },
  });

  if (stamp) {
    await tx.serviceStamp.delete({ where: { id: stamp.id } });

    const reward = await tx.stampReward.findUnique({
      where: {
        customerId_cycleNumber: {
          customerId: stamp.customerId,
          cycleNumber: stamp.cycleNumber,
        },
      },
      select: { id: true, status: true },
    });

    // O ciclo deixou de estar completo: remove o prêmio ainda não usado.
    if (reward?.status === "AVAILABLE") {
      await tx.stampReward.delete({ where: { id: reward.id } });
    }
  }

  return { reversedPoints: earn.points };
}

// ─────────────────────────────────────────────────────────────────────────────
// Carteira do cliente
// ─────────────────────────────────────────────────────────────────────────────

export async function getWalletForCustomer(
  customerId: string,
): Promise<WalletView> {
  const [customer, program, transactions, redemptions, rewards, stamps, stampRewards] =
    await Promise.all([
      prisma.customer.findUnique({
        where: { id: customerId },
        select: {
          id: true,
          loyaltyPoints: true,
          loyaltyPointsEarned: true,
          loyaltyPointsRedeemed: true,
        },
      }),
      getLoyaltyProgram(),
      prisma.loyaltyTransaction.findMany({
        where: { customerId },
        select: {
          id: true,
          kind: true,
          points: true,
          sourceType: true,
          sourceId: true,
          description: true,
          createdAt: true,
          createdBy: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.loyaltyRedemption.findMany({
        where: { customerId },
        select: {
          id: true,
          code: true,
          pointsCost: true,
          status: true,
          requestedAt: true,
          deliveredAt: true,
          canceledAt: true,
          cancelReason: true,
          reward: { select: { name: true } },
        },
        orderBy: { requestedAt: "desc" },
        take: 100,
      }),
      listLoyaltyRewards(),
      prisma.serviceStamp.count({ where: { customerId } }),
      prisma.stampReward.findMany({
        where: { customerId },
        select: {
          id: true,
          cycleNumber: true,
          label: true,
          status: true,
          issuedAt: true,
          usedAt: true,
        },
        orderBy: { issuedAt: "desc" },
      }),
    ]);

  if (!customer) throw errors.notFound("Cliente não encontrado.");

  const currentCycle =
    (await prisma.stampReward.count({ where: { customerId } })) + 1;
  const stampsInCycle = await prisma.serviceStamp.count({
    where: { customerId, cycleNumber: currentCycle },
  });

  const nextCandidate =
    rewards
      .filter((reward) => reward.costPoints > customer.loyaltyPoints)
      .sort((a, b) => a.costPoints - b.costPoints)[0] ??
    rewards.sort((a, b) => a.costPoints - b.costPoints)[0] ??
    null;

  return {
    customerId: customer.id,
    balance: customer.loyaltyPoints,
    earned: customer.loyaltyPointsEarned,
    redeemed: customer.loyaltyPointsRedeemed,
    program,
    transactions: transactions.map((row) => ({
      id: row.id,
      kind: row.kind,
      points: row.points,
      sourceType: row.sourceType,
      sourceId: row.sourceId,
      description: row.description,
      actorName: row.createdBy?.name ?? null,
      createdAt: row.createdAt.toISOString(),
    })),
    redemptions: redemptions.map((row) => ({
      id: row.id,
      code: row.code,
      rewardName: row.reward.name,
      pointsCost: row.pointsCost,
      status: row.status,
      requestedAt: row.requestedAt.toISOString(),
      deliveredAt: row.deliveredAt?.toISOString() ?? null,
      canceledAt: row.canceledAt?.toISOString() ?? null,
      cancelReason: row.cancelReason,
    })),
    rewards: rewards,
    stampsInCycle,
    stampGoal: program.stampGoal,
    currentCycle,
    stampRewards: stampRewards.map((row) => ({
      id: row.id,
      cycleNumber: row.cycleNumber,
      label: row.label,
      status: row.status,
      issuedAt: row.issuedAt.toISOString(),
      usedAt: row.usedAt?.toISOString() ?? null,
    })),
    nextReward: nextCandidate
      ? {
          name: nextCandidate.name,
          costPoints: nextCandidate.costPoints,
          missing: Math.max(0, nextCandidate.costPoints - customer.loyaltyPoints),
        }
      : null,
  };
}

export async function getWalletForUser(userId: string): Promise<WalletView> {
  const customer = await prisma.customer.findUnique({
    where: { userId },
    select: { id: true },
  });

  if (!customer) {
    throw errors.notFound(
      "Seu usuário ainda não está vinculado a um cadastro de cliente.",
    );
  }

  return getWalletForCustomer(customer.id);
}

// ─────────────────────────────────────────────────────────────────────────────
// Clientes (staff)
// ─────────────────────────────────────────────────────────────────────────────

export async function listLoyaltyCustomers(params?: {
  query?: string;
  limit?: number;
}): Promise<LoyaltyCustomerRow[]> {
  const query = params?.query?.trim();
  const program = await getLoyaltyProgram();

  const rows = await prisma.customer.findMany({
    where: {
      anonymizedAt: null,
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: "insensitive" } },
              { email: { contains: query, mode: "insensitive" } },
              { phone: { contains: query.replace(/\D/g, "") || query } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      loyaltyPoints: true,
      loyaltyPointsEarned: true,
      loyaltyPointsRedeemed: true,
      redemptions: {
        where: { status: "PENDING" },
        select: { id: true },
      },
      stampRewards: {
        select: { id: true, status: true },
      },
      stamps: { select: { cycleNumber: true } },
      appointments: {
        where: { status: "COMPLETED" },
        select: { startsAt: true },
        orderBy: { startsAt: "desc" },
        take: 1,
      },
    },
    orderBy: [{ loyaltyPoints: "desc" }, { name: "asc" }],
    take: params?.limit ?? 50,
  });

  return rows.map((row) => {
    const currentCycle = row.stampRewards.length + 1;
    const stampsInCycle = row.stamps.filter(
      (stamp) => stamp.cycleNumber === currentCycle,
    ).length;

    return {
      id: row.id,
      name: row.name,
      phone: row.phone,
      email: row.email,
      points: row.loyaltyPoints,
      earned: row.loyaltyPointsEarned,
      redeemed: row.loyaltyPointsRedeemed,
      stampsInCycle,
      stampGoal: program.stampGoal,
      availableStampRewards: row.stampRewards.filter(
        (reward) => reward.status === "AVAILABLE",
      ).length,
      pendingRedemptions: row.redemptions.length,
      lastVisitAt: row.appointments[0]?.startsAt.toISOString() ?? null,
    };
  });
}

export async function getLoyaltyCustomerDetail(customerId: string): Promise<
  WalletView & {
    customer: { id: string; name: string; phone: string; email: string | null };
    completedAppointments: number;
    paidAppointments: number;
  }
> {
  const [wallet, customer, completed, paid] = await Promise.all([
    getWalletForCustomer(customerId),
    prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true, name: true, phone: true, email: true },
    }),
    prisma.appointment.count({
      where: { customerId, status: "COMPLETED" },
    }),
    prisma.appointment.count({
      where: {
        customerId,
        status: "COMPLETED",
        payments: { some: { status: "PAID" } },
      },
    }),
  ]);

  if (!customer) throw errors.notFound("Cliente não encontrado.");

  return {
    ...wallet,
    customer,
    completedAppointments: completed,
    paidAppointments: paid,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Resgates
// ─────────────────────────────────────────────────────────────────────────────

function generateRedemptionCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  let code = "FID";
  for (const byte of bytes) code += alphabet[byte % alphabet.length];
  return code;
}

export async function requestLoyaltyRedemption(params: {
  customerId: string;
  rewardId: string;
  actorUserId: string;
}): Promise<{ id: string; code: string; pointsCost: number }> {
  const reward = await prisma.loyaltyReward.findUnique({
    where: { id: params.rewardId },
    select: {
      id: true,
      name: true,
      costPoints: true,
      isActive: true,
      deletedAt: true,
    },
  });

  if (!reward || reward.deletedAt || !reward.isActive) {
    throw errors.notFound("Recompensa indisponível.");
  }

  const created = await prisma.$transaction(async (tx) => {
    // Débito condicional: falha inteiro se o saldo não cobrir o custo.
    const debited = await tx.customer.updateMany({
      where: {
        id: params.customerId,
        loyaltyPoints: { gte: reward.costPoints },
      },
      data: {
        loyaltyPoints: { decrement: reward.costPoints },
        loyaltyPointsRedeemed: { increment: reward.costPoints },
      },
    });

    if (debited.count === 0) {
      throw errors.validation(
        "Pontos insuficientes para resgatar esta recompensa.",
        { points: ["Saldo insuficiente."] },
      );
    }

    const redemption = await tx.loyaltyRedemption.create({
      data: {
        code: generateRedemptionCode(),
        customerId: params.customerId,
        rewardId: reward.id,
        pointsCost: reward.costPoints,
        status: "PENDING",
        notes: reward.name,
      },
      select: { id: true, code: true, pointsCost: true },
    });

    await tx.loyaltyTransaction.create({
      data: {
        customerId: params.customerId,
        kind: "REDEEM",
        points: -reward.costPoints,
        sourceType: "REDEMPTION",
        sourceId: redemption.id,
        description: `Resgate: ${reward.name}`,
        createdById: params.actorUserId,
      },
    });

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      actorRole: "CLIENT",
      action: "loyalty.redemption.request",
      entity: "loyalty_redemption",
      entityId: redemption.id,
      after: {
        reward: reward.name,
        pointsCost: reward.costPoints,
        code: redemption.code,
      },
    });

    return redemption;
  });

  return created;
}

export async function deliverLoyaltyRedemption(params: {
  redemptionId: string;
  actor: { userId: string; role: string };
}): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const updated = await tx.loyaltyRedemption.updateMany({
      where: { id: params.redemptionId, status: "PENDING" },
      data: {
        status: "DELIVERED",
        deliveredAt: new Date(),
        deliveredById: params.actor.userId,
      },
    });

    if (updated.count === 0) {
      throw new AppError(
        "INVALID_STATE",
        "Este resgate não está pendente.",
      );
    }

    await writeAuditLog(tx, {
      actorUserId: params.actor.userId,
      actorRole: params.actor.role,
      action: "loyalty.redemption.deliver",
      entity: "loyalty_redemption",
      entityId: params.redemptionId,
      after: { status: "DELIVERED" },
    });
  });
}

export async function cancelLoyaltyRedemption(params: {
  redemptionId: string;
  reason?: string | null;
  actor: { userId: string; role: string };
}): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const current = await tx.loyaltyRedemption.findUnique({
      where: { id: params.redemptionId },
      select: {
        id: true,
        customerId: true,
        pointsCost: true,
        status: true,
        reward: { select: { name: true } },
      },
    });

    if (!current) throw errors.notFound("Resgate não encontrado.");

    if (current.status !== "PENDING") {
      throw new AppError(
        "INVALID_STATE",
        "Somente resgates pendentes podem ser cancelados.",
      );
    }

    await tx.loyaltyRedemption.update({
      where: { id: params.redemptionId },
      data: {
        status: "CANCELED",
        canceledAt: new Date(),
        cancelReason: params.reason ?? null,
      },
    });

    await tx.customer.update({
      where: { id: current.customerId },
      data: {
        loyaltyPoints: { increment: current.pointsCost },
        loyaltyPointsRedeemed: { decrement: current.pointsCost },
      },
    });

    await tx.loyaltyTransaction.create({
      data: {
        customerId: current.customerId,
        kind: "REVERSAL",
        points: current.pointsCost,
        sourceType: "REDEMPTION",
        sourceId: current.id,
        description: `Cancelamento de resgate: ${current.reward.name}`,
        createdById: params.actor.userId,
      },
    });

    await writeAuditLog(tx, {
      actorUserId: params.actor.userId,
      actorRole: params.actor.role,
      action: "loyalty.redemption.cancel",
      entity: "loyalty_redemption",
      entityId: current.id,
      before: { status: "PENDING" },
      after: {
        status: "CANCELED",
        reason: params.reason ?? null,
        refundedPoints: current.pointsCost,
      },
    });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Pedidos da loja
// ─────────────────────────────────────────────────────────────────────────────

/** Credita pontos de um pedido pago. Idempotente por (PRODUCT_ORDER, id). */
export async function awardOrderLoyalty(
  tx: Prisma.TransactionClient,
  params: { orderId: string; actorUserId: string | null },
): Promise<{ points: number; skipped: string | null }> {
  const order = await tx.productOrder.findUnique({
    where: { id: params.orderId },
    select: {
      id: true,
      number: true,
      customerId: true,
      paymentStatus: true,
      totalCents: true,
      status: true,
    },
  });

  if (!order) return { points: 0, skipped: "NOT_FOUND" };
  if (order.status === "CANCELED") return { points: 0, skipped: "CANCELED" };
  if (order.paymentStatus !== "PAID" || order.totalCents <= 0) {
    return { points: 0, skipped: "NOT_PAID" };
  }

  const program = await getProgramRow(tx);
  if (!program.isActive) return { points: 0, skipped: "PROGRAM_INACTIVE" };

  const points =
    Math.floor(order.totalCents / 1000) * program.productPointsPerTenReais;

  if (points <= 0) return { points: 0, skipped: "BELOW_MINIMUM" };

  const created = await tx.loyaltyTransaction.createMany({
    data: [
      {
        customerId: order.customerId,
        kind: "EARN",
        points,
        sourceType: "PRODUCT_ORDER",
        sourceId: order.id,
        description: `Pedido #${String(order.number).padStart(6, "0")}`,
        createdById: params.actorUserId,
      },
    ],
    skipDuplicates: true,
  });

  if (created.count === 0) return { points: 0, skipped: "ALREADY_AWARDED" };

  await tx.customer.update({
    where: { id: order.customerId },
    data: {
      loyaltyPoints: { increment: points },
      loyaltyPointsEarned: { increment: points },
    },
  });

  return { points, skipped: null };
}

export async function reverseOrderLoyalty(
  tx: Prisma.TransactionClient,
  params: { orderId: string; actorUserId: string | null; reason?: string | null },
): Promise<{ reversedPoints: number }> {
  const earn = await tx.loyaltyTransaction.findFirst({
    where: {
      sourceType: "PRODUCT_ORDER",
      sourceId: params.orderId,
      kind: "EARN",
    },
    select: { id: true, customerId: true, points: true },
  });

  if (!earn) return { reversedPoints: 0 };

  const already = await tx.loyaltyTransaction.findFirst({
    where: {
      sourceType: "PRODUCT_ORDER",
      sourceId: params.orderId,
      kind: "REVERSAL",
    },
    select: { id: true },
  });
  if (already) return { reversedPoints: 0 };

  const customer = await tx.customer.findUnique({
    where: { id: earn.customerId },
    select: { loyaltyPoints: true },
  });

  if (!customer || customer.loyaltyPoints < earn.points) {
    throw new AppError(
      "INVALID_STATE",
      "O cliente já utilizou os pontos do pedido. O estorno exige ajuste manual.",
    );
  }

  await tx.loyaltyTransaction.create({
    data: {
      customerId: earn.customerId,
      kind: "REVERSAL",
      points: -earn.points,
      sourceType: "PRODUCT_ORDER",
      sourceId: params.orderId,
      description: params.reason ?? "Estorno de pedido",
      createdById: params.actorUserId,
    },
  });

  await tx.customer.update({
    where: { id: earn.customerId },
    data: {
      loyaltyPoints: { decrement: earn.points },
      loyaltyPointsEarned: { decrement: earn.points },
    },
  });

  return { reversedPoints: earn.points };
}

// ─────────────────────────────────────────────────────────────────────────────
// Benefício do cartão
// ─────────────────────────────────────────────────────────────────────────────

/** Prêmios disponíveis do cliente de um atendimento (para a tela de conclusão). */
export async function listStampRewardsForAppointment(
  appointmentId: string,
): Promise<{ id: string; label: string; cycleNumber: number }[]> {
  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: { customerId: true },
  });

  if (!appointment) throw errors.notFound("Agendamento não encontrado.");

  return prisma.stampReward.findMany({
    where: { customerId: appointment.customerId, status: "AVAILABLE" },
    select: { id: true, label: true, cycleNumber: true },
    orderBy: { cycleNumber: "asc" },
  });
}

/** Marca o benefício como utilizado (fora do fluxo de conclusão). */
export async function useStampReward(params: {
  rewardId: string;
  appointmentId?: string | null;
  notes?: string | null;
  actor: { userId: string; role: string };
}): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const reward = await tx.stampReward.findUnique({
      where: { id: params.rewardId },
      select: {
        id: true,
        customerId: true,
        status: true,
        label: true,
        cycleNumber: true,
      },
    });

    if (!reward) throw errors.notFound("Benefício não encontrado.");
    if (reward.status !== "AVAILABLE") {
      throw new AppError("INVALID_STATE", "Este benefício não está disponível.");
    }

    if (params.appointmentId) {
      const appointment = await tx.appointment.findUnique({
        where: { id: params.appointmentId },
        select: { customerId: true, status: true, usedStampRewardId: true },
      });
      if (!appointment || appointment.customerId !== reward.customerId) {
        throw errors.validation("O atendimento não pertence a este cliente.");
      }
      if (appointment.status === "COMPLETED") {
        throw new AppError(
          "INVALID_STATE",
          "Atendimento já concluído. Use o benefício antes de concluir.",
        );
      }
      if (appointment.usedStampRewardId) {
        throw new AppError("INVALID_STATE", "Este atendimento já usa um benefício.");
      }

      await tx.appointment.update({
        where: { id: params.appointmentId },
        data: { usedStampRewardId: reward.id },
      });
    }

    await tx.stampReward.update({
      where: { id: reward.id },
      data: {
        status: "USED",
        usedAt: new Date(),
        usedById: params.actor.userId,
        notes: params.notes ?? null,
      },
    });

    await writeAuditLog(tx, {
      actorUserId: params.actor.userId,
      actorRole: params.actor.role,
      action: "loyalty.stamp_reward.use",
      entity: "stamp_reward",
      entityId: reward.id,
      before: { status: "AVAILABLE" },
      after: {
        status: "USED",
        label: reward.label,
        cycleNumber: reward.cycleNumber,
        appointmentId: params.appointmentId ?? null,
      },
    });
  });
}

/**
 * Aplica o benefício dentro da conclusão do atendimento.
 * Retorna true se aplicou; lança se o benefício não servir.
 */
export async function attachStampRewardToAppointment(
  tx: Prisma.TransactionClient,
  params: { appointmentId: string; rewardId: string; actorUserId: string },
): Promise<void> {
  const appointment = await tx.appointment.findUnique({
    where: { id: params.appointmentId },
    select: { id: true, customerId: true, status: true, usedStampRewardId: true },
  });

  if (!appointment) throw errors.notFound("Agendamento não encontrado.");

  const reward = await tx.stampReward.findUnique({
    where: { id: params.rewardId },
    select: { id: true, customerId: true, status: true },
  });

  if (!reward) throw errors.notFound("Benefício não encontrado.");
  if (reward.customerId !== appointment.customerId) {
    throw errors.validation("O benefício não pertence a este cliente.");
  }
  if (reward.status !== "AVAILABLE") {
    throw new AppError("INVALID_STATE", "Este benefício não está disponível.");
  }

  await tx.stampReward.update({
    where: { id: reward.id },
    data: {
      status: "USED",
      usedAt: new Date(),
      usedById: params.actorUserId,
    },
  });

  await tx.appointment.update({
    where: { id: appointment.id },
    data: { usedStampRewardId: reward.id },
  });
}

/** Cliente cancela o próprio resgate pendente (devolve os pontos). */
export async function cancelOwnRedemption(params: {
  redemptionId: string;
  userId: string;
}): Promise<void> {
  const customer = await prisma.customer.findUnique({
    where: { userId: params.userId },
    select: { id: true },
  });

  if (!customer) throw errors.notFound("Cadastro de cliente não encontrado.");

  const redemption = await prisma.loyaltyRedemption.findUnique({
    where: { id: params.redemptionId },
    select: { customerId: true },
  });

  if (!redemption || redemption.customerId !== customer.id) {
    throw errors.notFound("Resgate não encontrado.");
  }

  await cancelLoyaltyRedemption({
    redemptionId: params.redemptionId,
    reason: "Cancelado pelo cliente",
    actor: { userId: params.userId, role: "CLIENT" },
  });
}
