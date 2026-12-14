import "server-only";

import { prisma } from "@/server/db/client";
import { getBusinessSettings } from "@/server/services/availability-service";
import { getRevenueByService } from "@/server/services/finance-service";
import { localToUtc } from "@/domain/time";

/**
 * Relatórios operacionais.
 *
 * Separar faturamento da barbearia de remuneração de funcionário é regra do
 * projeto: aqui calculamos produção (atendimentos e receita paga), nunca salário.
 * Comissão existe apenas como campo preparatório.
 */

export type TeamPerformanceRow = {
  professionalId: string;
  name: string;
  completed: number;
  revenueCents: number;
  uniqueClients: number;
  canceled: number;
  noShows: number;
  occupancyPercent: number;
  commissionedBps: number;
};

export type LoyaltyReport = {
  pointsIssued: number;
  pointsRedeemed: number;
  pointsReversed: number;
  customersWithPoints: number;
  pendingRedemptions: number;
  deliveredRedemptions: number;
  availableStampRewards: number;
  stampsIssued: number;
  topCustomers: { id: string; name: string; points: number }[];
};

export type StoreReport = {
  ordersTotal: number;
  byStatus: { status: string; count: number }[];
  byPayment: { status: string; count: number }[];
  revenueCents: number;
  pendingOrders: number;
  activeReservations: number;
  reservedQuantity: number;
  topProducts: { name: string; quantity: number; totalCents: number }[];
};

export type SubscriptionReport = {
  active: number;
  pending: number;
  overdue: number;
  expired: number;
  mrrCents: number;
  usagesThisMonth: number;
  overduePaymentsCents: number;
  renewingSoon: {
    id: string;
    customerName: string;
    planName: string;
    periodEnd: string;
    remaining: number;
  }[];
};

function daysBetween(from: string, to: string): string[] {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  const start = Date.UTC(fy!, fm! - 1, fd!);
  const end = Date.UTC(ty!, tm! - 1, td!);
  const days: string[] = [];
  for (let time = start; time <= end; time += 86_400_000) {
    days.push(new Date(time).toISOString().slice(0, 10));
    if (days.length > 120) break;
  }
  return days;
}

function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
}

function minutesBetween(open: string, close: string): number {
  const [oh, om] = open.split(":").map(Number);
  const [ch, cm] = close.split(":").map(Number);
  return Math.max(0, ch! * 60 + cm! - (oh! * 60 + om!));
}

// ─────────────────────────────────────────────────────────────────────────────
// Equipe
// ─────────────────────────────────────────────────────────────────────────────

export async function getTeamPerformance(params: {
  from: string;
  to: string;
}): Promise<TeamPerformanceRow[]> {
  const settings = await getBusinessSettings();
  const fromUtc = localToUtc(params.from, "00:00:00", settings.timezone);
  const toUtc = localToUtc(params.to, "23:59:59", settings.timezone);
  const fromDate = new Date(`${params.from}T00:00:00.000Z`);
  const toDate = new Date(`${params.to}T00:00:00.000Z`);

  const [professionals, hours, completed, canceled, booked] = await Promise.all([
    prisma.professional.findMany({
      where: { isActive: true },
      select: {
        id: true,
        displayName: true,
        commissionPercentBps: true,
      },
      orderBy: { displayName: "asc" },
    }),
    prisma.businessHour.findMany({
      select: {
        professionalId: true,
        weekday: true,
        isOpen: true,
        openTime: true,
        closeTime: true,
        breakStart: true,
        breakEnd: true,
      },
    }),
    prisma.appointment.findMany({
      where: {
        status: "COMPLETED",
        serviceDate: { gte: fromDate, lte: toDate },
      },
      select: {
        professionalId: true,
        customerId: true,
        priceCents: true,
        payments: { where: { status: "PAID" }, select: { amountCents: true }, take: 1 },
      },
    }),
    prisma.appointment.findMany({
      where: {
        status: { in: ["CANCELED", "NO_SHOW"] },
        serviceDate: { gte: fromDate, lte: toDate },
      },
      select: { professionalId: true, status: true },
    }),
    prisma.appointment.findMany({
      where: {
        status: { in: ["PENDING", "CONFIRMED", "IN_PROGRESS", "COMPLETED"] },
        serviceDate: { gte: fromDate, lte: toDate },
      },
      select: { professionalId: true, durationMin: true },
    }),
  ]);

  const days = daysBetween(params.from, params.to);
  const generalHours = new Map(
    hours.filter((row) => row.professionalId === null).map((row) => [row.weekday, row]),
  );

  function availableMinutes(professionalId: string): number {
    const own = new Map(
      hours
        .filter((row) => row.professionalId === professionalId)
        .map((row) => [row.weekday, row]),
    );

    let total = 0;
    for (const day of days) {
      const weekday = weekdayOf(day);
      const row = own.get(weekday) ?? generalHours.get(weekday);
      if (!row?.isOpen) continue;
      let minutes = minutesBetween(row.openTime, row.closeTime);
      if (row.breakStart && row.breakEnd) {
        minutes -= minutesBetween(row.breakStart, row.breakEnd);
      }
      total += Math.max(0, minutes);
    }
    return total;
  }

  return professionals.map((professional) => {
    const completedRows = completed.filter(
      (row) => row.professionalId === professional.id,
    );
    const revenueCents = completedRows.reduce(
      (sum, row) => sum + (row.payments[0]?.amountCents ?? 0),
      0,
    );
    const uniqueClients = new Set(completedRows.map((row) => row.customerId)).size;

    const canceledCount = canceled.filter(
      (row) => row.professionalId === professional.id && row.status === "CANCELED",
    ).length;
    const noShows = canceled.filter(
      (row) => row.professionalId === professional.id && row.status === "NO_SHOW",
    ).length;

    const bookedMinutes = booked
      .filter((row) => row.professionalId === professional.id)
      .reduce((sum, row) => sum + row.durationMin, 0);

    const available = availableMinutes(professional.id);
    const occupancy =
      available > 0 ? Math.min(100, Math.round((bookedMinutes / available) * 100)) : 0;

    return {
      professionalId: professional.id,
      name: professional.displayName,
      completed: completedRows.length,
      revenueCents,
      uniqueClients,
      canceled: canceledCount,
      noShows,
      occupancyPercent: occupancy,
      commissionedBps: professional.commissionPercentBps,
    };
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Fidelidade
// ─────────────────────────────────────────────────────────────────────────────

export async function getLoyaltyReport(params: {
  from: string;
  to: string;
}): Promise<LoyaltyReport> {
  const settings = await getBusinessSettings();
  const fromUtc = localToUtc(params.from, "00:00:00", settings.timezone);
  const toUtc = localToUtc(params.to, "23:59:59", settings.timezone);

  const [issued, redeemed, reversed, customers, redemptions, stamps, rewards, top] =
    await Promise.all([
      prisma.loyaltyTransaction.aggregate({
        where: { kind: "EARN", createdAt: { gte: fromUtc, lte: toUtc } },
        _sum: { points: true },
      }),
      prisma.loyaltyTransaction.aggregate({
        where: { kind: "REDEEM", createdAt: { gte: fromUtc, lte: toUtc } },
        _sum: { points: true },
      }),
      prisma.loyaltyTransaction.aggregate({
        where: { kind: "REVERSAL", createdAt: { gte: fromUtc, lte: toUtc } },
        _sum: { points: true },
      }),
      prisma.customer.count({ where: { loyaltyPoints: { gt: 0 }, anonymizedAt: null } }),
      prisma.loyaltyRedemption.findMany({
        where: { requestedAt: { gte: fromUtc, lte: toUtc } },
        select: { status: true },
      }),
      prisma.serviceStamp.count({ where: { createdAt: { gte: fromUtc, lte: toUtc } } }),
      prisma.stampReward.count({ where: { status: "AVAILABLE" } }),
      prisma.customer.findMany({
        where: { loyaltyPoints: { gt: 0 }, anonymizedAt: null },
        select: { id: true, name: true, loyaltyPoints: true },
        orderBy: { loyaltyPoints: "desc" },
        take: 5,
      }),
    ]);

  return {
    pointsIssued: issued._sum.points ?? 0,
    pointsRedeemed: Math.abs(redeemed._sum.points ?? 0),
    pointsReversed: Math.abs(reversed._sum.points ?? 0),
    customersWithPoints: customers,
    pendingRedemptions: redemptions.filter((row) => row.status === "PENDING").length,
    deliveredRedemptions: redemptions.filter((row) => row.status === "DELIVERED").length,
    availableStampRewards: rewards,
    stampsIssued: stamps,
    topCustomers: top.map((row) => ({
      id: row.id,
      name: row.name,
      points: row.loyaltyPoints,
    })),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Loja
// ─────────────────────────────────────────────────────────────────────────────

export async function getStoreReport(params: {
  from: string;
  to: string;
}): Promise<StoreReport> {
  const settings = await getBusinessSettings();
  const fromUtc = localToUtc(params.from, "00:00:00", settings.timezone);
  const toUtc = localToUtc(params.to, "23:59:59", settings.timezone);

  const [orders, paidOrders, reservations, pending] = await Promise.all([
    prisma.productOrder.findMany({
      where: { createdAt: { gte: fromUtc, lte: toUtc } },
      select: {
        status: true,
        paymentStatus: true,
        totalCents: true,
        items: {
          select: {
            productNameSnapshot: true,
            quantity: true,
            lineTotalCents: true,
          },
        },
      },
    }),
    prisma.financialTransaction.findMany({
      where: {
        orderId: { not: null },
        status: "PAID",
        paidAt: { gte: fromUtc, lte: toUtc },
      },
      select: { amountCents: true },
    }),
    prisma.stockReservation.aggregate({
      where: { status: "ACTIVE" },
      _count: { _all: true },
      _sum: { quantity: true },
    }),
    prisma.productOrder.count({
      where: { status: { in: ["RECEIVED", "AWAITING_CONFIRMATION", "PREPARING", "READY"] } },
    }),
  ]);

  const byStatus = new Map<string, number>();
  const byPayment = new Map<string, number>();
  const products = new Map<string, { quantity: number; totalCents: number }>();

  for (const order of orders) {
    byStatus.set(order.status, (byStatus.get(order.status) ?? 0) + 1);
    byPayment.set(
      order.paymentStatus,
      (byPayment.get(order.paymentStatus) ?? 0) + 1,
    );

    if (order.paymentStatus === "PAID") {
      for (const item of order.items) {
        const current = products.get(item.productNameSnapshot) ?? {
          quantity: 0,
          totalCents: 0,
        };
        current.quantity += Number(item.quantity);
        current.totalCents += item.lineTotalCents;
        products.set(item.productNameSnapshot, current);
      }
    }
  }

  return {
    ordersTotal: orders.length,
    byStatus: [...byStatus.entries()].map(([status, count]) => ({ status, count })),
    byPayment: [...byPayment.entries()].map(([status, count]) => ({ status, count })),
    revenueCents: paidOrders.reduce((sum, row) => sum + row.amountCents, 0),
    pendingOrders: pending,
    activeReservations: reservations._count._all,
    reservedQuantity: Number(reservations._sum.quantity ?? 0),
    topProducts: [...products.entries()]
      .map(([name, value]) => ({ name, ...value }))
      .sort((a, b) => b.totalCents - a.totalCents)
      .slice(0, 5),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Assinaturas
// ─────────────────────────────────────────────────────────────────────────────

export async function getSubscriptionReport(): Promise<SubscriptionReport> {
  const today = new Date().toISOString().slice(0, 10);
  const todayDate = new Date(`${today}T00:00:00.000Z`);
  const inSevenDays = new Date(todayDate.getTime() + 7 * 86_400_000);

  const [groups, activeRows, usages, overdue, soon] = await Promise.all([
    prisma.customerSubscription.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.customerSubscription.findMany({
      where: { status: "ACTIVE" },
      select: { priceCentsSnapshot: true },
    }),
    prisma.subscriptionUsage.count({
      where: { periodStart: { gte: new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`) } },
    }),
    prisma.subscriptionPayment.aggregate({
      where: { status: "OVERDUE" },
      _sum: { amountCents: true },
    }),
    prisma.customerSubscription.findMany({
      where: {
        status: { in: ["ACTIVE", "OVERDUE"] },
        currentPeriodEnd: { gte: todayDate, lte: inSevenDays },
      },
      select: {
        id: true,
        currentPeriodEnd: true,
        includedServicesSnapshot: true,
        planNameSnapshot: true,
        customer: { select: { name: true } },
      },
      orderBy: { currentPeriodEnd: "asc" },
      take: 10,
    }),
  ]);

  const counts = new Map(groups.map((row) => [row.status, row._count._all]));

  return {
    active: counts.get("ACTIVE") ?? 0,
    pending: counts.get("PENDING") ?? 0,
    overdue: counts.get("OVERDUE") ?? 0,
    expired: counts.get("EXPIRED") ?? 0,
    mrrCents: activeRows.reduce((sum, row) => sum + row.priceCentsSnapshot, 0),
    usagesThisMonth: usages,
    overduePaymentsCents: overdue._sum.amountCents ?? 0,
    renewingSoon: soon.map((row) => ({
      id: row.id,
      customerName: row.customer.name,
      planName: row.planNameSnapshot,
      periodEnd: row.currentPeriodEnd.toISOString().slice(0, 10),
      remaining: row.includedServicesSnapshot,
    })),
  };
}

export type ServiceRevenueRow = { name: string; total: number; count: number };

export async function getServiceRevenue(params: {
  from: string;
  to: string;
}): Promise<ServiceRevenueRow[]> {
  return getRevenueByService(params);
}

// ─────────────────────────────────────────────────────────────────────────────
// Alertas para o dashboard
// ─────────────────────────────────────────────────────────────────────────────

export type DashboardAlerts = {
  pendingOrders: number;
  pendingRedemptions: number;
  overdueSubscriptions: number;
  activeSubscriptions: number;
  pendingPayments: number;
  availableStampRewards: number;
};

export type ReportsPayload = {
  period: { from: string; to: string };
  team: TeamPerformanceRow[];
  loyalty: LoyaltyReport;
  store: StoreReport;
  subscriptions: SubscriptionReport;
  services: ServiceRevenueRow[];
  alerts: DashboardAlerts;
};

export async function getReportsPayload(params: {
  from: string;
  to: string;
}): Promise<ReportsPayload> {
  const [team, loyalty, store, subscriptions, services, alerts] =
    await Promise.all([
      getTeamPerformance(params),
      getLoyaltyReport(params),
      getStoreReport(params),
      getSubscriptionReport(),
      getServiceRevenue(params),
      getDashboardAlerts(),
    ]);

  return {
    period: params,
    team,
    loyalty,
    store,
    subscriptions,
    services,
    alerts,
  };
}

export async function getDashboardAlerts(): Promise<DashboardAlerts> {
  const [
    pendingOrders,
    pendingRedemptions,
    overdueSubscriptions,
    activeSubscriptions,
    pendingPayments,
    availableStampRewards,
  ] = await Promise.all([
    prisma.productOrder.count({
      where: { status: { in: ["RECEIVED", "AWAITING_CONFIRMATION", "PREPARING", "READY"] } },
    }),
    prisma.loyaltyRedemption.count({ where: { status: "PENDING" } }),
    prisma.customerSubscription.count({ where: { status: "OVERDUE" } }),
    prisma.customerSubscription.count({ where: { status: "ACTIVE" } }),
    prisma.financialTransaction.count({ where: { status: "PENDING" } }),
    prisma.stampReward.count({ where: { status: "AVAILABLE" } }),
  ]);

  return {
    pendingOrders,
    pendingRedemptions,
    overdueSubscriptions,
    activeSubscriptions,
    pendingPayments,
    availableStampRewards,
  };
}
