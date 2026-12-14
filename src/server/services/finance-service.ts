import "server-only";

import { prisma } from "@/server/db/client";
import { AppError, errors } from "@/lib/errors";
import { writeAuditLog } from "@/server/audit/log";
import type {
  FinancialStatus,
  FinancialType,
  PaymentMethod,
  Prisma,
} from "@/generated/prisma/client";
import { localToUtc, toLocalDateString } from "@/domain/time";
import {
  buildDailySeries as domainBuildDailySeries,
  percentChange,
  previousMonthWindow as domainPreviousMonthWindow,
  resolvePeriod,
  type PeriodKey,
  type PeriodWindow,
} from "@/domain/finance";
import { getBusinessSettings } from "./availability-service";
import type {
  ExpenseInput,
  IncomeInput,
  CompletionPaymentInput,
} from "@/lib/validations/finance";

/**
 * Financeiro.
 *
 * Regra de reconhecimento (explícita na UI):
 *   Receita existe quando o atendimento está CONCLUÍDO e o pagamento está PAID.
 *   Agendamento criado não é receita. Concluído sem pagamento = "a receber".
 *   Lucro estimado = receitas pagas − despesas pagas (regime de caixa).
 *
 * Anti-duplicidade:
 *   · `payments.appointmentId` é UNIQUE → um pagamento por atendimento
 *   · `financial_transactions.paymentId` é UNIQUE → uma receita por pagamento
 *   · a transição de status é guardada, então concluir duas vezes não gera nada
 */

export type { PeriodKey, PeriodWindow };
export { resolvePeriod };

// previousMonthWindow e buildDailySeries vêm do domínio (funções puras).
const previousMonthWindow = domainPreviousMonthWindow;
const buildSeries = (
  transactions: { type: FinancialType; amountCents: number; paidAt: Date | null }[],
  window: PeriodWindow,
  timezone: string,
) => domainBuildDailySeries(transactions, window, timezone);

// ─────────────────────────────────────────────────────────────────────────────
// Categorias
// ─────────────────────────────────────────────────────────────────────────────

export async function listFinancialCategories(): Promise<
  { id: string; name: string; type: FinancialType }[]
> {
  return prisma.financialCategory.findMany({
    where: { isActive: true },
    select: { id: true, name: true, type: true },
    orderBy: [{ type: "asc" }, { name: "asc" }],
  });
}

async function resolveCategory(
  tx: Prisma.TransactionClient,
  categoryId: string | null | undefined,
  type: FinancialType,
  fallbackName: string,
): Promise<string> {
  if (categoryId) {
    const found = await tx.financialCategory.findFirst({
      where: { id: categoryId, type },
      select: { id: true },
    });
    if (!found) {
      throw errors.validation("Categoria incompatível com o tipo de lançamento.", {
        categoryId: ["Selecione uma categoria do mesmo tipo."],
      });
    }
    return found.id;
  }

  const fallback = await tx.financialCategory.findFirst({
    where: { name: fallbackName, type },
    select: { id: true },
  });

  if (fallback) return fallback.id;

  const created = await tx.financialCategory.create({
    data: { name: fallbackName, type, isSystem: true },
    select: { id: true },
  });
  return created.id;
}

// ─────────────────────────────────────────────────────────────────────────────
// Receita automática do atendimento
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Cria pagamento e lançamento de um atendimento concluído.
 * DEVE ser chamado dentro da transação que conclui o atendimento.
 *
 * O lançamento é criado SEMPRE — pago ou pendente. Receita pendente precisa
 * existir para aparecer em "a receber"; sem isso, concluir sem pagamento
 * faria o valor desaparecer do financeiro.
 */
export async function createIncomeForAppointment(
  tx: Prisma.TransactionClient,
  params: {
    appointmentId: string;
    appointmentCode: string;
    priceCents: number;
    customerName: string;
    serviceName: string;
    actorUserId: string;
    payment?: CompletionPaymentInput | null;
  },
): Promise<{ amountCents: number; status: FinancialStatus; method: PaymentMethod | null }> {
  const amountCents = params.payment?.amountCents ?? params.priceCents;

  if (amountCents <= 0) {
    // Atendimento gratuito/cortesia: nada a lançar.
    return { amountCents: 0, status: "PAID", method: null };
  }

  const method = params.payment?.method ?? "CASH";
  const markPaid = params.payment?.markPaid ?? true;
  const now = new Date();
  const settings = await getBusinessSettings();
  const today = toLocalDateString(now, settings.timezone);

  // Um pagamento por atendimento (UNIQUE appointmentId).
  const existing = await tx.payment.findUnique({
    where: { appointmentId: params.appointmentId },
    select: { id: true, amountCents: true, status: true, method: true },
  });

  if (existing) {
    return {
      amountCents: existing.amountCents,
      status: existing.status,
      method: existing.method,
    };
  }

  const payment = await tx.payment.create({
    data: {
      appointmentId: params.appointmentId,
      amountCents,
      method,
      status: markPaid ? "PAID" : "PENDING",
      paidAt: markPaid ? now : null,
      createdById: params.actorUserId,
    },
    select: { id: true },
  });

  const categoryId = await resolveCategory(tx, null, "INCOME", "Serviços");

  // Uma receita por pagamento (UNIQUE paymentId).
  await tx.financialTransaction.create({
    data: {
      type: "INCOME",
      categoryId,
      description: `${params.serviceName} — ${params.customerName} (${params.appointmentCode})`,
      amountCents,
      status: markPaid ? "PAID" : "PENDING",
      competenceDate: new Date(`${today}T00:00:00.000Z`),
      dueDate: markPaid ? null : new Date(`${today}T00:00:00.000Z`),
      paidAt: markPaid ? now : null,
      method: markPaid ? method : null,
      appointmentId: params.appointmentId,
      paymentId: payment.id,
      createdById: params.actorUserId,
    },
  });

  return { amountCents, status: markPaid ? "PAID" : "PENDING", method };
}

/**
 * Receita de venda de produto.
 * Chamada dentro da transação que baixa o estoque (SALE_OUT).
 */
export async function createIncomeForProductSale(
  tx: Prisma.TransactionClient,
  params: {
    productName: string;
    quantity: number;
    unitPriceCents: number;
    amountCents: number;
    method: PaymentMethod;
    actorUserId: string;
    timezone: string;
  },
): Promise<{ id: string }> {
  const now = new Date();
  const today = toLocalDateString(now, params.timezone);
  const categoryId = await resolveCategory(tx, null, "INCOME", "Venda de produtos");

  return tx.financialTransaction.create({
    data: {
      type: "INCOME",
      categoryId,
      description: `Venda de produto: ${params.productName} × ${params.quantity}`,
      amountCents: params.amountCents,
      status: "PAID",
      competenceDate: new Date(`${today}T00:00:00.000Z`),
      paidAt: now,
      method: params.method,
      createdById: params.actorUserId,
    },
    select: { id: true },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Lançamentos manuais
// ─────────────────────────────────────────────────────────────────────────────

export async function registerIncome(
  input: IncomeInput,
  actor: { userId: string; role: string },
): Promise<{ id: string }> {
  const settings = await getBusinessSettings();
  const today = toLocalDateString(new Date(), settings.timezone);
  const competenceDate = input.competenceDate ?? today;
  const paidAt = input.status === "PAID" ? (input.paidAt ?? competenceDate) : null;

  const created = await prisma.$transaction(async (tx) => {
    const categoryId = await resolveCategory(tx, input.categoryId, "INCOME", "Outras receitas");

    const transaction = await tx.financialTransaction.create({
      data: {
        type: "INCOME",
        categoryId,
        description: input.description,
        amountCents: input.amountCents,
        status: input.status,
        competenceDate: new Date(`${competenceDate}T00:00:00.000Z`),
        paidAt: paidAt ? localToUtc(paidAt, "12:00", settings.timezone) : null,
        method: input.method,
        notes: input.notes ?? null,
        createdById: actor.userId,
      },
      select: { id: true },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "finance.income.create",
      entity: "financial_transaction",
      entityId: transaction.id,
      after: {
        description: input.description,
        amountCents: input.amountCents,
        status: input.status,
        method: input.method,
      },
    });

    return transaction;
  });

  return { id: created.id };
}

export async function registerExpense(
  input: ExpenseInput,
  actor: { userId: string; role: string },
): Promise<{ id: string }> {
  const settings = await getBusinessSettings();
  const today = toLocalDateString(new Date(), settings.timezone);
  const competenceDate = input.dueDate ?? today;

  const created = await prisma.$transaction(async (tx) => {
    const categoryId = await resolveCategory(tx, input.categoryId, "EXPENSE", "Outras despesas");

    const transaction = await tx.financialTransaction.create({
      data: {
        type: "EXPENSE",
        categoryId,
        description: input.description,
        amountCents: input.amountCents,
        status: input.status,
        competenceDate: new Date(`${competenceDate}T00:00:00.000Z`),
        dueDate: input.dueDate ? new Date(`${input.dueDate}T00:00:00.000Z`) : null,
        paidAt:
          input.status === "PAID" && input.paidAt
            ? localToUtc(input.paidAt, "12:00", settings.timezone)
            : null,
        method: input.method ?? null,
        notes:
          [input.notes, input.supplier ? `Fornecedor: ${input.supplier}` : null]
            .filter(Boolean)
            .join(" · ") || null,
        createdById: actor.userId,
      },
      select: { id: true },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "finance.expense.create",
      entity: "financial_transaction",
      entityId: transaction.id,
      after: {
        description: input.description,
        amountCents: input.amountCents,
        status: input.status,
        dueDate: input.dueDate ?? null,
      },
    });

    return transaction;
  });

  return { id: created.id };
}

/**
 * Baixa um lançamento pendente (despesa a pagar ou receita a receber).
 * Nunca duplica: a guarda `status = PENDING` garante idempotência.
 */
export async function settlePendingTransaction(
  transactionId: string,
  params: { paidAt?: string | null; method?: PaymentMethod | null },
  actor: { userId: string; role: string },
): Promise<void> {
  const settings = await getBusinessSettings();
  const current = await prisma.financialTransaction.findUnique({
    where: { id: transactionId },
    select: {
      id: true,
      type: true,
      status: true,
      amountCents: true,
      paymentId: true,
    },
  });

  if (!current) throw errors.notFound("Lançamento não encontrado.");

  if (current.status !== "PENDING") {
    throw new AppError("INVALID_STATE", "Este lançamento não está pendente.");
  }

  const paidAt = params.paidAt ?? toLocalDateString(new Date(), settings.timezone);

  await prisma.$transaction(async (tx) => {
    const updated = await tx.financialTransaction.updateMany({
      where: { id: transactionId, status: "PENDING" },
      data: {
        status: "PAID",
        paidAt: localToUtc(paidAt, "12:00", settings.timezone),
        ...(params.method ? { method: params.method } : {}),
      },
    });

    if (updated.count === 0) {
      throw new AppError("INVALID_STATE", "Este lançamento já foi baixado.");
    }

    // Mantém o pagamento do atendimento em sincronia com a receita.
    if (current.type === "INCOME" && current.paymentId) {
      await tx.payment.update({
        where: { id: current.paymentId },
        data: {
          status: "PAID",
          paidAt: localToUtc(paidAt, "12:00", settings.timezone),
          ...(params.method ? { method: params.method } : {}),
        },
      });

      // Pontos/selo nascem agora, na mesma transação da confirmação.
      const payment = await tx.payment.findUnique({
        where: { id: current.paymentId },
        select: { appointmentId: true, amountCents: true },
      });

      if (payment) {
        const loyaltyService = await import("./loyalty-service");
        await loyaltyService.awardAppointmentLoyalty(tx, {
          appointmentId: payment.appointmentId,
          actorUserId: actor.userId,
        });
      }
    }

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "finance.transaction.settle",
      entity: "financial_transaction",
      entityId: transactionId,
      before: { status: "PENDING" },
      after: { status: "PAID", paidAt, type: current.type },
    });
  });
}

/**
 * Cancela um lançamento.
 *
 * Nunca apaga: o registro continua existindo com status CANCELED e motivo,
 * preservando a auditoria (regra 8 do projeto).
 */
export async function cancelTransaction(
  transactionId: string,
  reason: string,
  actor: { userId: string; role: string },
): Promise<void> {
  if (!reason || reason.trim().length < 3) {
    throw errors.validation("Informe o motivo do cancelamento.", {
      reason: ["Motivo obrigatório."],
    });
  }

  const current = await prisma.financialTransaction.findUnique({
    where: { id: transactionId },
    select: {
      id: true,
      status: true,
      amountCents: true,
      type: true,
      paymentId: true,
      appointmentId: true,
    },
  });

  if (!current) throw errors.notFound("Lançamento não encontrado.");

  if (current.status === "CANCELED") {
    throw errors.conflict("Este lançamento já está cancelado.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.financialTransaction.update({
      where: { id: transactionId },
      data: {
        status: "CANCELED",
        canceledAt: new Date(),
        cancelReason: reason.trim().slice(0, 300),
      },
    });

    // Pagamento vinculado não pode continuar "pago" se a receita foi cancelada.
    if (current.paymentId && current.status === "PAID") {
      await tx.payment.update({
        where: { id: current.paymentId },
        data: { status: "CANCELED" },
      });
    }

    /**
     * Estorno de fidelidade: pontos e selo do atendimento são revertidos.
     * Se o prêmio do ciclo já foi usado, a operação é bloqueada — integridade
     * acima de automação.
     */
    if (
      current.type === "INCOME" &&
      current.status === "PAID" &&
      current.appointmentId
    ) {
      const loyaltyService = await import("./loyalty-service");
      await loyaltyService.reverseAppointmentLoyalty(tx, {
        appointmentId: current.appointmentId,
        actorUserId: actor.userId,
        reason: `Estorno financeiro: ${reason.trim().slice(0, 200)}`,
      });
    }

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "finance.transaction.cancel",
      entity: "financial_transaction",
      entityId: transactionId,
      before: { status: current.status, amountCents: current.amountCents },
      after: { status: "CANCELED", reason: reason.trim() },
    });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Indicadores
// ─────────────────────────────────────────────────────────────────────────────

async function sumTransactions(
  where: Prisma.FinancialTransactionWhereInput,
): Promise<number> {
  const result = await prisma.financialTransaction.aggregate({
    where,
    _sum: { amountCents: true },
  });
  return result._sum.amountCents ?? 0;
}

export type FinanceSummary = {
  timezone: string;
  period: { key: PeriodKey; label: string; from: string; to: string };
  revenue: { day: number; week: number; month: number; year: number };
  received: number;
  receivable: number;
  expensesPaid: number;
  expensesPending: number;
  profit: number;
  averageTicket: number;
  completedAppointments: number;
  pendingAppointments: number;
  byMethod: { method: string; total: number }[];
  series: { date: string; income: number; expense: number }[];
  monthComparison: { current: number; previous: number; changePercent: number };
  previousMonthProfit: number;
};

export async function getFinanceSummary(params: {
  period: PeriodKey;
  now?: Date;
}): Promise<FinanceSummary> {
  const settings = await getBusinessSettings();
  const now = params.now ?? new Date();
  const tz = settings.timezone;

  const window = resolvePeriod(params.period, tz, now);
  const today = resolvePeriod("day", tz, now);
  const week = resolvePeriod("week", tz, now);
  const month = resolvePeriod("month", tz, now);
  const year = resolvePeriod("year", tz, now);
  const previousMonth = previousMonthWindow(tz, now);

  const paidIn = (
    w: PeriodWindow,
    type: FinancialType,
  ): Prisma.FinancialTransactionWhereInput => ({
    type,
    status: "PAID",
    paidAt: { gte: w.start, lte: w.end },
  });

  const [
    dayRevenue,
    weekRevenue,
    monthRevenue,
    yearRevenue,
    received,
    expensesPaid,
    receivable,
    expensesPending,
    completedAppointments,
    pendingAppointments,
    byMethodRaw,
    periodTransactions,
    previousMonthRevenue,
    previousMonthExpenses,
  ] = await Promise.all([
    sumTransactions(paidIn(today, "INCOME")),
    sumTransactions(paidIn(week, "INCOME")),
    sumTransactions(paidIn(month, "INCOME")),
    sumTransactions(paidIn(year, "INCOME")),
    sumTransactions(paidIn(window, "INCOME")),
    sumTransactions(paidIn(window, "EXPENSE")),
    sumTransactions({ type: "INCOME", status: "PENDING" }),
    sumTransactions({ type: "EXPENSE", status: "PENDING" }),
    prisma.appointment.count({
      where: {
        status: "COMPLETED",
        completedAt: { gte: window.start, lte: window.end },
      },
    }),
    prisma.appointment.count({
      where: { status: { in: ["PENDING", "CONFIRMED", "IN_PROGRESS"] } },
    }),
    prisma.financialTransaction.groupBy({
      by: ["method"],
      where: { ...paidIn(window, "INCOME"), method: { not: null } },
      _sum: { amountCents: true },
    }),
    prisma.financialTransaction.findMany({
      where: {
        status: "PAID",
        paidAt: { gte: window.start, lte: window.end },
        type: { in: ["INCOME", "EXPENSE"] },
      },
      select: { type: true, amountCents: true, paidAt: true },
    }),
    sumTransactions(paidIn(previousMonth, "INCOME")),
    sumTransactions(paidIn(previousMonth, "EXPENSE")),
  ]);

  return {
    timezone: tz,
    period: {
      key: window.key,
      label: window.label,
      from: window.startDate,
      to: window.endDate,
    },
    revenue: {
      day: dayRevenue,
      week: weekRevenue,
      month: monthRevenue,
      year: yearRevenue,
    },
    received,
    receivable,
    expensesPaid,
    expensesPending,
    profit: received - expensesPaid,
    averageTicket:
      completedAppointments > 0
        ? Math.round(received / completedAppointments)
        : 0,
    completedAppointments,
    pendingAppointments,
    byMethod: byMethodRaw
      .filter((row) => row.method !== null)
      .map((row) => ({ method: row.method as string, total: row._sum.amountCents ?? 0 }))
      .sort((a, b) => b.total - a.total),
    series: buildSeries(periodTransactions, window, tz),
    monthComparison: {
      current: monthRevenue,
      previous: previousMonthRevenue,
      changePercent: percentChange(monthRevenue, previousMonthRevenue),
    },
    previousMonthProfit: previousMonthRevenue - previousMonthExpenses,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Listagem
// ─────────────────────────────────────────────────────────────────────────────

export type TransactionRow = {
  id: string;
  type: FinancialType;
  description: string;
  amountCents: number;
  status: FinancialStatus;
  method: string | null;
  categoryName: string | null;
  competenceDate: string;
  dueDate: string | null;
  paidAt: string | null;
  appointmentCode: string | null;
  notes: string | null;
  isOverdue: boolean;
};

export async function listTransactions(params: {
  type?: FinancialType;
  status?: FinancialStatus;
  from?: string;
  to?: string;
  limit?: number;
}): Promise<TransactionRow[]> {
  const settings = await getBusinessSettings();
  const today = toLocalDateString(new Date(), settings.timezone);

  const rows = await prisma.financialTransaction.findMany({
    where: {
      ...(params.type ? { type: params.type } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.from || params.to
        ? {
            competenceDate: {
              ...(params.from
                ? { gte: new Date(`${params.from}T00:00:00.000Z`) }
                : {}),
              ...(params.to ? { lte: new Date(`${params.to}T00:00:00.000Z`) } : {}),
            },
          }
        : {}),
    },
    select: {
      id: true,
      type: true,
      description: true,
      amountCents: true,
      status: true,
      method: true,
      competenceDate: true,
      dueDate: true,
      paidAt: true,
      notes: true,
      category: { select: { name: true } },
      appointment: { select: { code: true } },
    },
    orderBy: [{ competenceDate: "desc" }, { createdAt: "desc" }],
    take: params.limit ?? 50,
  });

  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    description: row.description,
    amountCents: row.amountCents,
    status: row.status,
    method: row.method,
    categoryName: row.category?.name ?? null,
    competenceDate: row.competenceDate.toISOString().slice(0, 10),
    dueDate: row.dueDate?.toISOString().slice(0, 10) ?? null,
    paidAt: row.paidAt?.toISOString() ?? null,
    appointmentCode: row.appointment?.code ?? null,
    notes: row.notes,
    isOverdue:
      row.type === "EXPENSE" &&
      row.status === "PENDING" &&
      row.dueDate !== null &&
      row.dueDate.toISOString().slice(0, 10) < today,
  }));
}

/** Receita por serviço no período (relatório). */
export async function getRevenueByService(params: {
  from: string;
  to: string;
}): Promise<{ name: string; total: number; count: number }[]> {
  const settings = await getBusinessSettings();
  const from = localToUtc(params.from, "00:00:00", settings.timezone);
  const to = localToUtc(params.to, "23:59:59", settings.timezone);

  const items = await prisma.appointmentItem.findMany({
    where: {
      appointment: {
        status: "COMPLETED",
        completedAt: { gte: from, lte: to },
      },
    },
    select: { nameSnapshot: true, priceCents: true, quantity: true },
  });

  const map = new Map<string, { total: number; count: number }>();
  for (const item of items) {
    const current = map.get(item.nameSnapshot) ?? { total: 0, count: 0 };
    current.total += item.priceCents * (item.quantity || 1);
    current.count += 1;
    map.set(item.nameSnapshot, current);
  }

  return [...map.entries()]
    .map(([name, value]) => ({ name, ...value }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 8);
}
