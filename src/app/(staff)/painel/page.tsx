import Link from "next/link";
import { CalendarDays, Clock, TrendingUp, Users } from "lucide-react";
import { requirePagePermission } from "@/server/auth/guards";
import { listAgenda } from "@/server/services/appointment-service";
import { getBusinessSettings } from "@/server/services/availability-service";
import { getDashboardAlerts } from "@/server/services/report-service";
import { prisma } from "@/server/db/client";
import { toLocalDateString, localToUtc, addDaysToDateString } from "@/domain/time";
import { formatCents, formatShortDate, formatTimeRange } from "@/lib/format";
import { StatusBadge } from "@/components/ui/badge";
import { formatDuration } from "@/lib/format";

export const metadata = { title: "Painel" };

export default async function StaffDashboardPage() {
  const context = await requirePagePermission("appointments:read:any");
  const settings = await getBusinessSettings();

  const today = toLocalDateString(new Date(), settings.timezone);
  const monthStart = `${today.slice(0, 7)}-01`;
  const monthEnd = addDaysToDateString(
    addDaysToDateString(`${today.slice(0, 7)}-01`, 32).slice(0, 8) + "01",
    -1,
  );

  const agenda = await listAgenda({ date: today });

  const [completedToday, monthAppointments, lowStock, dayPaid, monthPaid, alerts] =
    await Promise.all([
    prisma.appointment.findMany({
      where: {
        serviceDate: localToUtc(today, "00:00", settings.timezone),
        status: "COMPLETED",
      },
      select: { priceCents: true },
    }),
    prisma.appointment.findMany({
      where: {
        serviceDate: {
          gte: localToUtc(monthStart, "00:00", settings.timezone),
          lte: localToUtc(monthEnd, "23:59", settings.timezone),
        },
        status: "COMPLETED",
      },
      select: { priceCents: true },
    }),
    prisma.product.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        trackStock: true,
      },
      select: {
        id: true,
        name: true,
        currentStock: true,
        minStock: true,
        unit: true,
      },
      take: 50,
    }),
    prisma.financialTransaction.aggregate({
      where: {
        type: "INCOME",
        status: "PAID",
        paidAt: {
          gte: localToUtc(today, "00:00", settings.timezone),
          lte: localToUtc(today, "23:59:59", settings.timezone),
        },
      },
      _sum: { amountCents: true },
    }),
    prisma.financialTransaction.aggregate({
      where: {
        type: "INCOME",
        status: "PAID",
        paidAt: {
          gte: localToUtc(monthStart, "00:00", settings.timezone),
          lte: localToUtc(monthEnd, "23:59:59", settings.timezone),
        },
      },
      _sum: { amountCents: true },
    }),
    getDashboardAlerts(),
  ]);

  const dayRevenue = dayPaid._sum.amountCents ?? 0;
  const monthRevenue = monthPaid._sum.amountCents ?? 0;

  const lowStockItems = lowStock.filter(
    (product) => Number(product.currentStock) <= Number(product.minStock),
  );

  const activeToday = agenda.appointments.filter((a) =>
    ["PENDING", "CONFIRMED", "IN_PROGRESS"].includes(a.status),
  );

  const nextAppointment = activeToday
    .filter((a) => new Date(a.startsAt).getTime() >= Date.now())
    .sort(
      (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
    )[0];

  const cards = [
    {
      label: "Atendimentos hoje",
      value: String(activeToday.length),
      hint: `${completedToday.length} concluído(s)`,
      icon: CalendarDays,
    },
    {
      label: "Faturamento do dia",
      value: formatCents(dayRevenue),
      hint: "receitas pagas",
      icon: TrendingUp,
    },
    {
      label: "Faturamento do mês",
      value: formatCents(monthRevenue),
      hint: `${monthAppointments.length} atendimento(s)`,
      icon: TrendingUp,
    },
    {
      label: "Alertas de estoque",
      value: String(lowStockItems.length),
      hint: "abaixo do mínimo",
      icon: Users,
    },
  ];

  return (
    <div>
      <p className="label-eyebrow">Painel</p>
      <h1 className="mt-1.5 font-display text-3xl text-cream-50">Dashboard</h1>
      <p className="mt-1 text-sm text-ink-300">
        {formatShortDate(today)} · Bem-vindo, {context.user.name.split(" ")[0]}.
      </p>

      <div className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-5"
            >
              <div className="flex items-start justify-between">
                <p className="text-xs uppercase tracking-[0.14em] text-ink-400">
                  {card.label}
                </p>
                <Icon className="size-4 text-ink-500" aria-hidden />
              </div>
              <p className="mt-2.5 font-display text-2xl text-cream-50">
                {card.value}
              </p>
              <p className="mt-0.5 text-xs text-ink-500">{card.hint}</p>
            </div>
          );
        })}
      </div>

      <section className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        <PendingLink
          href="/painel/pedidos"
          label="Pedidos em andamento"
          value={alerts.pendingOrders}
        />
        <PendingLink
          href="/painel/fidelidade"
          label="Resgates a validar"
          value={alerts.pendingRedemptions}
        />
        <PendingLink
          href="/painel/assinaturas"
          label="Assinaturas inadimplentes"
          value={alerts.overdueSubscriptions}
        />
        <PendingLink
          href="/painel/financeiro"
          label="Lançamentos pendentes"
          value={alerts.pendingPayments}
        />
        <PendingLink
          href="/painel/fidelidade"
          label="Benefícios do cartão disponíveis"
          value={alerts.availableStampRewards}
        />
        <PendingLink
          href="/painel/assinaturas"
          label="Assinaturas ativas"
          value={alerts.activeSubscriptions}
        />
      </section>

      <div className="mt-6 grid gap-4 lg:grid-cols-5">
        {/* Próximos atendimentos */}
        <section className="lg:col-span-3">
          <div className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900">
            <div className="flex items-center justify-between border-b border-ink-800 px-5 py-3.5">
              <h2 className="font-display text-lg text-cream-50">
                Próximos atendimentos
              </h2>
              <Link
                href="/painel/agenda"
                className="text-xs text-brass-400 underline-offset-4 hover:underline"
              >
                Ver agenda
              </Link>
            </div>

            {activeToday.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-ink-400">
                Nenhum atendimento ativo hoje.
              </p>
            ) : (
              <ul className="divide-y divide-ink-800">
                {activeToday.slice(0, 6).map((appointment) => (
                  <li
                    key={appointment.id}
                    className="flex items-center justify-between gap-3 px-5 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-12 shrink-0 font-mono text-sm text-brass-300">
                        {formatTimeRange(
                          appointment.startsAt,
                          appointment.endsAt,
                          settings.timezone,
                        ).split("–")[0]}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm text-cream-100">
                          {appointment.customerName}
                        </p>
                        <p className="truncate text-xs text-ink-400">
                          {appointment.serviceName}
                        </p>
                      </div>
                    </div>
                    <StatusBadge status={appointment.status} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Alertas e contexto */}
        <section className="space-y-4 lg:col-span-2">
          <div className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-5">
            <h2 className="font-display text-lg text-cream-50">Próximo cliente</h2>

            {nextAppointment ? (
              <div className="mt-3">
                <p className="text-lg text-cream-50">{nextAppointment.customerName}</p>
                <p className="mt-0.5 text-sm text-ink-300">
                  {nextAppointment.serviceName}
                </p>
                <p className="mt-2 flex items-center gap-1.5 text-sm text-brass-300">
                  <Clock className="size-3.5" aria-hidden />
                  {formatTimeRange(
                    nextAppointment.startsAt,
                    nextAppointment.endsAt,
                    settings.timezone,
                  )}
                  {" · "}
                  {formatDuration(nextAppointment.durationMin)}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-ink-400">
                Nenhum atendimento pendente para hoje.
              </p>
            )}
          </div>

          <div className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg text-cream-50">Estoque</h2>
              <Link
                href="/painel/estoque"
                className="text-xs text-brass-400 underline-offset-4 hover:underline"
              >
                Gerenciar
              </Link>
            </div>

            {lowStockItems.length === 0 ? (
              <p className="mt-2 text-sm text-ink-400">
                Nenhum produto abaixo do mínimo.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {lowStockItems.slice(0, 4).map((product) => (
                  <li
                    key={product.id}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="truncate text-ink-200">{product.name}</span>
                    <span className="shrink-0 font-mono text-xs text-[var(--color-status-pending)]">
                      {Number(product.currentStock)} {product.unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function PendingLink({
  href,
  label,
  value,
}: {
  href: string;
  label: string;
  value: number;
}) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between gap-3 rounded-md border border-ink-700 bg-ink-900 px-3.5 py-2.5 text-sm transition hover:border-brass-500/50 hover:bg-ink-800"
    >
      <span className="text-ink-300">{label}</span>
      <span
        className={
          value > 0
            ? "font-mono text-base text-brass-300"
            : "font-mono text-base text-ink-500"
        }
      >
        {value}
      </span>
    </Link>
  );
}
