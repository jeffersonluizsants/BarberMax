import "server-only";

import { prisma } from "@/server/db/client";
import { AppError, errors } from "@/lib/errors";
import { writeAuditLog } from "@/server/audit/log";
import { toLocalDateString } from "@/domain/time";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Assinaturas mensais.
 *
 * Regras:
 *  · um cliente tem no máximo uma assinatura vigente (índice parcial no banco);
 *  · cada atendimento consome no máximo uma utilização (`UNIQUE(appointment_id)`);
 *  · o limite mensal é validado com lock da assinatura + contagem da competência;
 *  · serviço coberto não gera pagamento nem receita fictícia;
 *  · mensalidade paga gera UMA receita (`UNIQUE(subscription_payment_id)`);
 *  · inadimplência suspende benefícios; pagar reativa;
 *  · snapshots preservam o contrato quando o plano é editado.
 */

export type SubscriptionPlanRow = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  includedServices: number;
  durationDays: number;
  productDiscountPercentBps: number;
  priorityBooking: boolean;
  benefits: string[];
  isActive: boolean;
  sortOrder: number;
  serviceIds: string[];
  serviceNames: string[];
  activeSubscribers: number;
};

export type SubscriptionPaymentRow = {
  id: string;
  periodStart: string;
  periodEnd: string;
  amountCents: number;
  status: string;
  dueDate: string;
  paidAt: string | null;
  method: string | null;
};

export type SubscriptionUsageRow = {
  id: string;
  appointmentId: string;
  usedAt: string;
  serviceName: string;
  appointmentDate: string;
};

export type SubscriptionRow = {
  id: string;
  customer: { id: string; name: string; phone: string; email: string | null };
  planName: string;
  priceCents: number;
  includedServices: number;
  productDiscountPercentBps: number;
  status: string;
  periodStart: string;
  periodEnd: string;
  autoRenew: boolean;
  usedThisPeriod: number;
  remaining: number;
  payments: SubscriptionPaymentRow[];
  usages?: SubscriptionUsageRow[];
};

export type ClientSubscriptionView = {
  plans: SubscriptionPlanRow[];
  subscription: SubscriptionRow | null;
  history: SubscriptionRow[];
};

async function todayAndTimezone(): Promise<{ today: string; timezone: string }> {
  const settings = await prisma.businessSetting.findUnique({
    where: { id: "1" },
    select: { timezone: true },
  });
  const timezone = settings?.timezone ?? "America/Bahia";
  return { today: toLocalDateString(new Date(), timezone), timezone };
}

function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function isoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function addDays(value: string, days: number): string {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function planToRow(row: {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  includedServices: number;
  durationDays: number;
  productDiscountPercentBps: number;
  priorityBooking: boolean;
  benefits: string[];
  isActive: boolean;
  sortOrder: number;
  services: { service: { id: string; name: string } }[];
  _count: { subscriptions: number };
}): SubscriptionPlanRow {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    priceCents: row.priceCents,
    includedServices: row.includedServices,
    durationDays: row.durationDays,
    productDiscountPercentBps: row.productDiscountPercentBps,
    priorityBooking: row.priorityBooking,
    benefits: row.benefits,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    serviceIds: row.services.map((item) => item.service.id),
    serviceNames: row.services.map((item) => item.service.name),
    activeSubscribers: row._count.subscriptions,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Planos
// ─────────────────────────────────────────────────────────────────────────────

export async function listSubscriptionPlans(options?: {
  includeInactive?: boolean;
}): Promise<SubscriptionPlanRow[]> {
  const rows = await prisma.subscriptionPlan.findMany({
    where: {
      deletedAt: null,
      ...(options?.includeInactive ? {} : { isActive: true }),
    },
    select: {
      id: true,
      name: true,
      description: true,
      priceCents: true,
      includedServices: true,
      durationDays: true,
      productDiscountPercentBps: true,
      priorityBooking: true,
      benefits: true,
      isActive: true,
      sortOrder: true,
      services: { select: { service: { select: { id: true, name: true } } } },
      _count: {
        select: {
          subscriptions: { where: { status: { in: ["PENDING", "ACTIVE", "OVERDUE"] } } },
        },
      },
    },
    orderBy: [{ sortOrder: "asc" }, { priceCents: "asc" }],
  });

  return rows.map(planToRow);
}

export async function createSubscriptionPlan(
  input: {
    name: string;
    description?: string | null;
    priceCents: number;
    includedServices: number;
    durationDays?: number;
    productDiscountPercentBps?: number;
    priorityBooking?: boolean;
    benefits?: string[];
    serviceIds?: string[];
    isActive?: boolean;
    sortOrder?: number;
  },
  actor: { userId: string; role: string },
): Promise<{ id: string }> {
  const serviceIds = [...new Set(input.serviceIds ?? [])];

  const created = await prisma.$transaction(async (tx) => {
    const plan = await tx.subscriptionPlan.create({
      data: {
        name: input.name,
        description: input.description ?? null,
        priceCents: input.priceCents,
        includedServices: input.includedServices,
        durationDays: input.durationDays ?? 30,
        productDiscountPercentBps: input.productDiscountPercentBps ?? 0,
        priorityBooking: input.priorityBooking ?? true,
        benefits: input.benefits ?? [],
        isActive: input.isActive ?? true,
        sortOrder: input.sortOrder ?? 0,
        services: {
          create: serviceIds.map((serviceId) => ({ serviceId })),
        },
      },
      select: { id: true },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "subscription.plan.create",
      entity: "subscription_plan",
      entityId: plan.id,
      after: {
        name: input.name,
        priceCents: input.priceCents,
        includedServices: input.includedServices,
      },
    });

    return plan;
  });

  return created;
}

export async function updateSubscriptionPlan(
  planId: string,
  input: {
    name?: string;
    description?: string | null;
    priceCents?: number;
    includedServices?: number;
    durationDays?: number;
    productDiscountPercentBps?: number;
    priorityBooking?: boolean;
    benefits?: string[];
    serviceIds?: string[];
    isActive?: boolean;
    sortOrder?: number;
  },
  actor: { userId: string; role: string },
): Promise<void> {
  const current = await prisma.subscriptionPlan.findUnique({
    where: { id: planId },
    select: { id: true, name: true, deletedAt: true, priceCents: true },
  });

  if (!current || current.deletedAt) {
    throw errors.notFound("Plano não encontrado.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.subscriptionPlan.update({
      where: { id: planId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.priceCents !== undefined ? { priceCents: input.priceCents } : {}),
        ...(input.includedServices !== undefined
          ? { includedServices: input.includedServices }
          : {}),
        ...(input.durationDays !== undefined
          ? { durationDays: input.durationDays }
          : {}),
        ...(input.productDiscountPercentBps !== undefined
          ? { productDiscountPercentBps: input.productDiscountPercentBps }
          : {}),
        ...(input.priorityBooking !== undefined
          ? { priorityBooking: input.priorityBooking }
          : {}),
        ...(input.benefits !== undefined ? { benefits: input.benefits } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
    });

    if (input.serviceIds !== undefined) {
      await tx.subscriptionPlanService.deleteMany({ where: { planId } });
      const unique = [...new Set(input.serviceIds)];
      if (unique.length > 0) {
        await tx.subscriptionPlanService.createMany({
          data: unique.map((serviceId) => ({ planId, serviceId })),
        });
      }
    }

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "subscription.plan.update",
      entity: "subscription_plan",
      entityId: planId,
      before: { name: current.name, priceCents: current.priceCents },
      after: input as Record<string, unknown>,
    });
  });
}

export async function deleteSubscriptionPlan(
  planId: string,
  actor: { userId: string; role: string },
): Promise<void> {
  const current = await prisma.subscriptionPlan.findUnique({
    where: { id: planId },
    select: { id: true, name: true, deletedAt: true },
  });

  if (!current || current.deletedAt) {
    throw errors.notFound("Plano não encontrado.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.subscriptionPlan.update({
      where: { id: planId },
      data: { isActive: false, deletedAt: new Date() },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "subscription.plan.delete",
      entity: "subscription_plan",
      entityId: planId,
      before: { name: current.name },
      after: { deletedAt: new Date().toISOString() },
    });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Assinaturas
// ─────────────────────────────────────────────────────────────────────────────

async function usedInPeriod(
  subscriptionId: string,
  periodStart: Date,
): Promise<number> {
  return prisma.subscriptionUsage.count({
    where: { subscriptionId, periodStart },
  });
}

async function refreshSubscriptionsInternal(): Promise<void> {
  const { today } = await todayAndTimezone();
  const todayDate = dateOnly(today);

  await prisma.subscriptionPayment.updateMany({
    where: { status: "PENDING", dueDate: { lt: todayDate } },
    data: { status: "OVERDUE" },
  });

  const overduePayments = await prisma.subscriptionPayment.findMany({
    where: { status: "OVERDUE" },
    select: { subscriptionId: true },
    distinct: ["subscriptionId"],
  });

  if (overduePayments.length > 0) {
    await prisma.customerSubscription.updateMany({
      where: {
        id: { in: overduePayments.map((row) => row.subscriptionId) },
        status: { in: ["PENDING", "ACTIVE"] },
      },
      data: { status: "OVERDUE" },
    });
  }

  await prisma.customerSubscription.updateMany({
    where: {
      status: { in: ["ACTIVE", "OVERDUE"] },
      currentPeriodEnd: { lt: todayDate },
    },
    data: { status: "EXPIRED" },
  });
}

/** Rotina de leitura: vencimentos e expiração. */
export async function refreshSubscriptions(): Promise<void> {
  await refreshSubscriptionsInternal();
}

async function toSubscriptionRow(
  row: {
    id: string;
    planNameSnapshot: string;
    priceCentsSnapshot: number;
    includedServicesSnapshot: number;
    productDiscountPercentBpsSnapshot: number;
    status: string;
    currentPeriodStart: Date;
    currentPeriodEnd: Date;
    autoRenew: boolean;
    customer: { id: string; name: string; phone: string; email: string | null };
    payments: {
      id: string;
      periodStart: Date;
      periodEnd: Date;
      amountCents: number;
      status: string;
      dueDate: Date;
      paidAt: Date | null;
      method: string | null;
    }[];
    usages: {
      id: string;
      appointmentId: string;
      usedAt: Date;
      appointment: { serviceDate: Date; items: { nameSnapshot: string }[] };
    }[];
  },
): Promise<SubscriptionRow> {
  const used = await usedInPeriod(row.id, row.currentPeriodStart);

  return {
    id: row.id,
    customer: row.customer,
    planName: row.planNameSnapshot,
    priceCents: row.priceCentsSnapshot,
    includedServices: row.includedServicesSnapshot,
    productDiscountPercentBps: row.productDiscountPercentBpsSnapshot,
    status: row.status,
    periodStart: isoDate(row.currentPeriodStart),
    periodEnd: isoDate(row.currentPeriodEnd),
    autoRenew: row.autoRenew,
    usedThisPeriod: used,
    remaining: Math.max(0, row.includedServicesSnapshot - used),
    payments: row.payments.map((payment) => ({
      id: payment.id,
      periodStart: isoDate(payment.periodStart),
      periodEnd: isoDate(payment.periodEnd),
      amountCents: payment.amountCents,
      status: payment.status,
      dueDate: isoDate(payment.dueDate),
      paidAt: payment.paidAt?.toISOString() ?? null,
      method: payment.method,
    })),
    usages: row.usages.map((usage) => ({
      id: usage.id,
      appointmentId: usage.appointmentId,
      usedAt: usage.usedAt.toISOString(),
      serviceName: usage.appointment.items[0]?.nameSnapshot ?? "Serviço",
      appointmentDate: isoDate(usage.appointment.serviceDate),
    })),
  };
}

const SUBSCRIPTION_SELECT = {
  id: true,
  planNameSnapshot: true,
  priceCentsSnapshot: true,
  includedServicesSnapshot: true,
  productDiscountPercentBpsSnapshot: true,
  status: true,
  currentPeriodStart: true,
  currentPeriodEnd: true,
  autoRenew: true,
  customer: { select: { id: true, name: true, phone: true, email: true } },
  payments: {
    select: {
      id: true,
      periodStart: true,
      periodEnd: true,
      amountCents: true,
      status: true,
      dueDate: true,
      paidAt: true,
      method: true,
    },
    orderBy: { periodStart: "desc" as const },
  },
  usages: {
    select: {
      id: true,
      appointmentId: true,
      usedAt: true,
      appointment: {
        select: {
          serviceDate: true,
          items: { select: { nameSnapshot: true }, take: 1 },
        },
      },
    },
    orderBy: { usedAt: "desc" as const },
    take: 50,
  },
} as const;

export async function getClientSubscriptionView(
  userId: string,
): Promise<ClientSubscriptionView> {
  await refreshSubscriptions();

  const plans = await listSubscriptionPlans();

  const customer = await prisma.customer.findUnique({
    where: { userId },
    select: { id: true },
  });

  if (!customer) {
    return { plans, subscription: null, history: [] };
  }

  const rows = await prisma.customerSubscription.findMany({
    where: { customerId: customer.id },
    select: SUBSCRIPTION_SELECT,
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const mapped = await Promise.all(rows.map(toSubscriptionRow));
  const current =
    mapped.find((row) =>
      ["PENDING", "ACTIVE", "OVERDUE"].includes(row.status),
    ) ?? null;

  return { plans, subscription: current, history: mapped };
}

export async function requestSubscription(params: {
  userId: string;
  planId: string;
}): Promise<{ id: string; planName: string }> {
  const customer = await prisma.customer.findUnique({
    where: { userId: params.userId },
    select: { id: true },
  });

  if (!customer) {
    throw errors.notFound(
      "Seu usuário ainda não está vinculado a um cadastro de cliente.",
    );
  }

  const plan = await prisma.subscriptionPlan.findUnique({
    where: { id: params.planId },
    select: {
      id: true,
      name: true,
      priceCents: true,
      includedServices: true,
      durationDays: true,
      productDiscountPercentBps: true,
      isActive: true,
      deletedAt: true,
    },
  });  if (!plan || plan.deletedAt || !plan.isActive) {
    throw errors.notFound("Plano indisponível.");
  }

  const existing = await prisma.customerSubscription.findFirst({
    where: {
      customerId: customer.id,
      status: { in: ["PENDING", "ACTIVE", "OVERDUE"] },
    },
    select: { id: true },
  });

  if (existing) {
    throw errors.conflict("Você já possui uma assinatura em andamento.");
  }

  const { today } = await todayAndTimezone();
  const periodStart = today;
  const periodEnd = addDays(today, plan.durationDays - 1);

  const created = await prisma.$transaction(async (tx) => {
    const subscription = await tx.customerSubscription.create({
      data: {
        customerId: customer.id,
        planId: plan.id,
        planNameSnapshot: plan.name,
        priceCentsSnapshot: plan.priceCents,
        includedServicesSnapshot: plan.includedServices,
        productDiscountPercentBpsSnapshot: plan.productDiscountPercentBps,
        durationDaysSnapshot: plan.durationDays,
        status: "PENDING",
        currentPeriodStart: dateOnly(periodStart),
        currentPeriodEnd: dateOnly(periodEnd),
      },
      select: { id: true },
    });

    await tx.subscriptionPayment.create({
      data: {
        subscriptionId: subscription.id,
        periodStart: dateOnly(periodStart),
        periodEnd: dateOnly(periodEnd),
        amountCents: plan.priceCents,
        status: "PENDING",
        dueDate: dateOnly(periodStart),
      },
    });

    await writeAuditLog(tx, {
      actorUserId: params.userId,
      actorRole: "CLIENT",
      action: "subscription.request",
      entity: "customer_subscription",
      entityId: subscription.id,
      after: {
        plan: plan.name,
        priceCents: plan.priceCents,
        periodStart,
        periodEnd,
      },
    });

    return subscription;
  });

  return { id: created.id, planName: plan.name };
}

export async function listSubscriptions(params?: {
  status?: string;
  query?: string;
  limit?: number;
}): Promise<SubscriptionRow[]> {
  await refreshSubscriptions();

  const query = params?.query?.trim();
  const digits = query?.replace(/\D/g, "");

  const rows = await prisma.customerSubscription.findMany({
    where: {
      ...(params?.status ? { status: params.status as never } : {}),
      ...(query
        ? {
            OR: [
              { planNameSnapshot: { contains: query, mode: "insensitive" } },
              { customer: { name: { contains: query, mode: "insensitive" } } },
              { customer: { phone: { contains: digits || query } } },
            ],
          }
        : {}),
    },
    select: SUBSCRIPTION_SELECT,
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: params?.limit ?? 100,
  });

  return Promise.all(rows.map(toSubscriptionRow));
}

export async function getSubscriptionDetail(
  subscriptionId: string,
): Promise<SubscriptionRow> {
  await refreshSubscriptions();

  const row = await prisma.customerSubscription.findUnique({
    where: { id: subscriptionId },
    select: SUBSCRIPTION_SELECT,
  });

  if (!row) throw errors.notFound("Assinatura não encontrada.");

  return toSubscriptionRow(row);
}

// ─────────────────────────────────────────────────────────────────────────────
// Pagamentos e ciclo de vida
// ─────────────────────────────────────────────────────────────────────────────

async function resolveIncomeCategory(tx: Prisma.TransactionClient): Promise<string | null> {
  const category = await tx.financialCategory.findFirst({
    where: {
      type: "INCOME",
      name: { in: ["Assinaturas", "Serviços"] },
    },
    orderBy: { name: "desc" },
    select: { id: true },
  });
  return category?.id ?? null;
}

export async function confirmSubscriptionPayment(
  paymentId: string,
  params: { method?: string | null; paidAt?: string | null },
  actor: { userId: string; role: string },
): Promise<void> {
  const { today } = await todayAndTimezone();

  await prisma.$transaction(async (tx) => {
    const payment = await tx.subscriptionPayment.findUnique({
      where: { id: paymentId },
      select: {
        id: true,
        subscriptionId: true,
        amountCents: true,
        status: true,
        periodStart: true,
        periodEnd: true,
        subscription: {
          select: {
            id: true,
            status: true,
            planNameSnapshot: true,
            currentPeriodEnd: true,
            customer: { select: { name: true } },
          },
        },
      },
    });

    if (!payment) throw errors.notFound("Mensalidade não encontrada.");
    if (payment.status === "PAID") {
      throw errors.conflict("Esta mensalidade já está paga.");
    }
    if (payment.status === "REFUNDED") {
      throw new AppError("INVALID_STATE", "Mensalidade estornada não pode ser reaberta.");
    }

    const paidAt = params.paidAt
      ? new Date(`${params.paidAt}T12:00:00.000Z`)
      : new Date();
    const method = (params.method ?? "CASH") as never;

    const updated = await tx.subscriptionPayment.updateMany({
      where: { id: paymentId, status: { in: ["PENDING", "OVERDUE"] } },
      data: {
        status: "PAID",
        paidAt,
        method,
        confirmedById: actor.userId,
      },
    });

    if (updated.count === 0) {
      throw new AppError("INVALID_STATE", "Esta mensalidade não está pendente.");
    }

    // Reativa a assinatura se o período ainda é válido.
    const stillValid =
      isoDate(payment.subscription.currentPeriodEnd) >= today;

    if (stillValid && payment.subscription.status !== "CANCELED") {
      await tx.customerSubscription.update({
        where: { id: payment.subscriptionId },
        data: { status: "ACTIVE" },
      });
    }

    const categoryId = await resolveIncomeCategory(tx);

    await tx.financialTransaction.create({
      data: {
        type: "INCOME",
        categoryId,
        description: `Assinatura ${payment.subscription.planNameSnapshot} — ${payment.subscription.customer.name}`,
        amountCents: payment.amountCents,
        status: "PAID",
        competenceDate: dateOnly(today),
        paidAt,
        method,
        subscriptionPaymentId: payment.id,
        createdById: actor.userId,
      },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "subscription.payment.confirm",
      entity: "subscription_payment",
      entityId: payment.id,
      before: { status: payment.status },
      after: { status: "PAID", amountCents: payment.amountCents },
    });
  });
}

export async function markSubscriptionPaymentOverdue(
  paymentId: string,
  actor: { userId: string; role: string },
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const payment = await tx.subscriptionPayment.findUnique({
      where: { id: paymentId },
      select: { id: true, subscriptionId: true, status: true },
    });

    if (!payment) throw errors.notFound("Mensalidade não encontrada.");
    if (payment.status !== "PENDING") {
      throw new AppError("INVALID_STATE", "Somente mensalidades pendentes podem atrasar.");
    }

    await tx.subscriptionPayment.update({
      where: { id: paymentId },
      data: { status: "OVERDUE" },
    });

    await tx.customerSubscription.update({
      where: { id: payment.subscriptionId },
      data: { status: "OVERDUE" },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "subscription.payment.overdue",
      entity: "subscription_payment",
      entityId: paymentId,
      after: { status: "OVERDUE" },
    });
  });
}

export async function refundSubscriptionPayment(
  paymentId: string,
  reason: string,
  actor: { userId: string; role: string },
): Promise<void> {
  if (!reason || reason.trim().length < 3) {
    throw errors.validation("Informe o motivo do estorno.", {
      reason: ["Motivo obrigatório."],
    });
  }

  await prisma.$transaction(async (tx) => {
    const payment = await tx.subscriptionPayment.findUnique({
      where: { id: paymentId },
      select: { id: true, subscriptionId: true, status: true },
    });

    if (!payment) throw errors.notFound("Mensalidade não encontrada.");
    if (payment.status !== "PAID") {
      throw new AppError("INVALID_STATE", "Esta mensalidade não está paga.");
    }

    await tx.subscriptionPayment.update({
      where: { id: paymentId },
      data: { status: "REFUNDED" },
    });

    await tx.financialTransaction.updateMany({
      where: { subscriptionPaymentId: paymentId, status: "PAID" },
      data: {
        status: "CANCELED",
        canceledAt: new Date(),
        cancelReason: reason.trim().slice(0, 300),
      },
    });

    await tx.customerSubscription.update({
      where: { id: payment.subscriptionId },
      data: { status: "OVERDUE" },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "subscription.payment.refund",
      entity: "subscription_payment",
      entityId: paymentId,
      before: { status: "PAID" },
      after: { status: "REFUNDED", reason: reason.trim() },
    });
  });
}

export async function renewSubscription(
  subscriptionId: string,
  actor: { userId: string; role: string },
): Promise<{ periodStart: string; periodEnd: string }> {
  const subscription = await prisma.customerSubscription.findUnique({
    where: { id: subscriptionId },
    select: {
      id: true,
      status: true,
      currentPeriodEnd: true,
      priceCentsSnapshot: true,
      durationDaysSnapshot: true,
    },
  });

  if (!subscription) throw errors.notFound("Assinatura não encontrada.");
  if (subscription.status === "CANCELED") {
    throw new AppError("INVALID_STATE", "Assinatura cancelada não pode ser renovada.");
  }

  const periodStart = addDays(isoDate(subscription.currentPeriodEnd), 1);
  const periodEnd = addDays(
    periodStart,
    Math.max(1, subscription.durationDaysSnapshot) - 1,
  );

  await prisma.$transaction(async (tx) => {
    await tx.customerSubscription.update({
      where: { id: subscriptionId },
      data: {
        status: "ACTIVE",
        currentPeriodStart: dateOnly(periodStart),
        currentPeriodEnd: dateOnly(periodEnd),
      },
    });

    await tx.subscriptionPayment.create({
      data: {
        subscriptionId,
        periodStart: dateOnly(periodStart),
        periodEnd: dateOnly(periodEnd),
        amountCents: subscription.priceCentsSnapshot,
        status: "PENDING",
        dueDate: dateOnly(periodStart),
      },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "subscription.renew",
      entity: "customer_subscription",
      entityId: subscriptionId,
      after: { periodStart, periodEnd },
    });
  });

  return { periodStart, periodEnd };
}

export async function cancelSubscription(
  subscriptionId: string,
  reason: string | null,
  actor: { userId: string; role: string },
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const updated = await tx.customerSubscription.updateMany({
      where: { id: subscriptionId, status: { not: "CANCELED" } },
      data: {
        status: "CANCELED",
        canceledAt: new Date(),
        notes: reason ? reason.trim().slice(0, 300) : null,
      },
    });

    if (updated.count === 0) {
      throw new AppError("INVALID_STATE", "Assinatura já cancelada.");
    }

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "subscription.cancel",
      entity: "customer_subscription",
      entityId: subscriptionId,
      after: { status: "CANCELED", reason: reason ?? null },
    });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Uso no atendimento
// ─────────────────────────────────────────────────────────────────────────────

export type AppointmentSubscriptionOption = {
  subscriptionId: string;
  planName: string;
  included: number;
  used: number;
  remaining: number;
  eligible: boolean;
};

export async function getAppointmentSubscriptionOptions(
  appointmentId: string,
): Promise<AppointmentSubscriptionOption[]> {
  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: {
      customerId: true,
      serviceDate: true,
      status: true,
      items: { select: { serviceId: true }, take: 1 },
    },
  });

  if (!appointment) throw errors.notFound("Agendamento não encontrado.");

  const subscription = await prisma.customerSubscription.findFirst({
    where: {
      customerId: appointment.customerId,
      status: "ACTIVE",
      currentPeriodStart: { lte: appointment.serviceDate },
      currentPeriodEnd: { gte: appointment.serviceDate },
    },
    select: {
      id: true,
      planNameSnapshot: true,
      includedServicesSnapshot: true,
      currentPeriodStart: true,
      plan: { select: { services: { select: { serviceId: true } } } },
    },
  });

  if (!subscription) return [];

  const serviceId = appointment.items[0]?.serviceId ?? null;
  const allowed = subscription.plan?.services.map((row) => row.serviceId) ?? [];
  const eligible =
    Boolean(serviceId) && (allowed.length === 0 || (serviceId ? allowed.includes(serviceId) : false));

  const used = await usedInPeriod(subscription.id, subscription.currentPeriodStart);

  return [
    {
      subscriptionId: subscription.id,
      planName: subscription.planNameSnapshot,
      included: subscription.includedServicesSnapshot,
      used,
      remaining: Math.max(0, subscription.includedServicesSnapshot - used),
      eligible,
    },
  ];
}

/** Consome uma utilização na conclusão do atendimento. */
export async function attachSubscriptionToAppointment(
  tx: Prisma.TransactionClient,
  params: { appointmentId: string; subscriptionId: string; actorUserId: string },
): Promise<void> {
  // Serializa o consumo do mesmo plano para não estourar o limite.
  await tx.$queryRaw`SELECT id FROM customer_subscriptions WHERE id = ${params.subscriptionId} FOR UPDATE`;

  const [subscription, appointment] = await Promise.all([
    tx.customerSubscription.findUnique({
      where: { id: params.subscriptionId },
      select: {
        id: true,
        customerId: true,
        status: true,
        includedServicesSnapshot: true,
        currentPeriodStart: true,
        currentPeriodEnd: true,
        planNameSnapshot: true,
        plan: { select: { services: { select: { serviceId: true } } } },
      },
    }),
    tx.appointment.findUnique({
      where: { id: params.appointmentId },
      select: {
        id: true,
        customerId: true,
        serviceDate: true,
        status: true,
        coveredBySubscriptionId: true,
        items: { select: { serviceId: true }, take: 1 },
      },
    }),
  ]);

  if (!subscription) throw errors.notFound("Assinatura não encontrada.");
  if (!appointment) throw errors.notFound("Agendamento não encontrado.");
  if (subscription.customerId !== appointment.customerId) {
    throw errors.validation("A assinatura não pertence a este cliente.");
  }
  if (subscription.status !== "ACTIVE") {
    throw new AppError(
      "INVALID_STATE",
      "Assinatura suspensa, vencida ou cancelada. Regularize a mensalidade.",
    );
  }
  if (
    appointment.serviceDate < subscription.currentPeriodStart ||
    appointment.serviceDate > subscription.currentPeriodEnd
  ) {
    throw new AppError(
      "INVALID_STATE",
      "O atendimento está fora da vigência da assinatura.",
    );
  }
  if (appointment.coveredBySubscriptionId) {
    throw new AppError("INVALID_STATE", "Este atendimento já usa a assinatura.");
  }

  const serviceId = appointment.items[0]?.serviceId ?? null;
  const allowed = subscription.plan?.services.map((row) => row.serviceId) ?? [];

  if (allowed.length > 0 && (!serviceId || !allowed.includes(serviceId))) {
    throw new AppError(
      "PROFESSIONAL_SERVICE_MISMATCH",
      "Este serviço não está incluído no plano do cliente.",
    );
  }

  const used = await tx.subscriptionUsage.count({
    where: {
      subscriptionId: subscription.id,
      periodStart: subscription.currentPeriodStart,
    },
  });

  if (used >= subscription.includedServicesSnapshot) {
    throw new AppError(
      "INVALID_STATE",
      "Limite mensal de serviços da assinatura atingido.",
    );
  }

  await tx.subscriptionUsage.create({
    data: {
      subscriptionId: subscription.id,
      appointmentId: appointment.id,
      periodStart: subscription.currentPeriodStart,
    },
  });

  await tx.appointment.update({
    where: { id: appointment.id },
    data: { coveredBySubscriptionId: subscription.id },
  });

  await writeAuditLog(tx, {
    actorUserId: params.actorUserId,
    actorRole: "PROFESSIONAL",
    action: "subscription.usage",
    entity: "customer_subscription",
    entityId: subscription.id,
    after: {
      appointmentId: appointment.id,
      plan: subscription.planNameSnapshot,
      used: used + 1,
      included: subscription.includedServicesSnapshot,
    },
  });
}
