"use client";

import { useState } from "react";
import {
  Award,
  CalendarCheck,
  CircleDollarSign,
  Crown,
  Loader2,
  Package,
  TrendingUp,
  Users,
} from "lucide-react";
import type {
  DashboardAlerts,
  LoyaltyReport,
  ServiceRevenueRow,
  StoreReport,
  SubscriptionReport,
  TeamPerformanceRow,
} from "@/server/services/report-service";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/card";
import { formatCents } from "@/lib/format";
import { cn } from "@/lib/utils";

export type ReportsPayload = {
  period: { from: string; to: string };
  team: TeamPerformanceRow[];
  loyalty: LoyaltyReport;
  store: StoreReport;
  subscriptions: SubscriptionReport;
  services: ServiceRevenueRow[];
  alerts: DashboardAlerts;
};

const PRESETS = [
  { key: "month", label: "Mês atual" },
  { key: "30", label: "Últimos 30 dias" },
  { key: "90", label: "Últimos 90 dias" },
] as const;

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function shiftDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y!, m! - 1, d!));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function presetRange(key: (typeof PRESETS)[number]["key"]): {
  from: string;
  to: string;
} {
  const today = todayIso();
  if (key === "30") return { from: shiftDays(today, -29), to: today };
  if (key === "90") return { from: shiftDays(today, -89), to: today };
  return { from: `${today.slice(0, 7)}-01`, to: today };
}

export function ReportsDashboard({ initial }: { initial: ReportsPayload }) {
  const [data, setData] = useState(initial);
  const [preset, setPreset] = useState<(typeof PRESETS)[number]["key"]>("month");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(next: (typeof PRESETS)[number]["key"]) {
    setPreset(next);
    setBusy(true);
    setError(null);
    try {
      const range = presetRange(next);
      const response = await fetch(
        `/api/v1/admin/reports?from=${range.from}&to=${range.to}`,
      );
      if (!response.ok) {
        setError("Não foi possível carregar o período.");
        return;
      }
      setData((await response.json()) as ReportsPayload);
    } catch {
      setError("Falha de conexão.");
    } finally {
      setBusy(false);
    }
  }

  const totalCompleted = data.team.reduce((sum, row) => sum + row.completed, 0);
  const totalRevenue = data.team.reduce((sum, row) => sum + row.revenueCents, 0);
  const averageOccupancy =
    data.team.length > 0
      ? Math.round(
          data.team.reduce((sum, row) => sum + row.occupancyPercent, 0) /
            data.team.length,
        )
      : 0;
  const averageTicket =
    totalCompleted > 0 ? Math.round(totalRevenue / totalCompleted) : 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label-eyebrow">Inteligência</p>
          <h1 className="mt-1.5 font-display text-3xl text-cream-50">Relatórios</h1>
          <p className="mt-1 text-sm text-ink-400">
            {data.period.from.split("-").reverse().join("/")} a{" "}
            {data.period.to.split("-").reverse().join("/")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {busy ? (
            <Loader2 className="size-4 animate-spin text-ink-500" aria-hidden />
          ) : null}
          <div className="flex rounded-md border border-ink-600 p-0.5">
            {PRESETS.map((item) => (
              <Button
                key={item.key}
                size="sm"
                variant={preset === item.key ? "primary" : "ghost"}
                onClick={() => void load(item.key)}
                disabled={busy}
              >
                {item.label}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={CircleDollarSign} label="Receita paga" value={formatCents(totalRevenue)} hint="atendimentos do período" />
        <Kpi icon={CalendarCheck} label="Atendimentos" value={String(totalCompleted)} hint="concluídos" />
        <Kpi icon={TrendingUp} label="Ticket médio" value={formatCents(averageTicket)} hint="receita ÷ atendimentos" />
        <Kpi icon={Users} label="Ocupação média" value={`${averageOccupancy}%`} hint="agenda vs. disponível" />
      </div>

      {/* Equipe */}
      <Card className="overflow-hidden">
        <SectionHeader title="Desempenho da equipe" subtitle="Produção, não remuneração" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-ink-950/40 text-left text-xs uppercase tracking-wide text-ink-500">
              <tr>
                <th className="px-4 py-2.5">Profissional</th>
                <th className="px-4 py-2.5 text-right">Atendimentos</th>
                <th className="px-4 py-2.5 text-right">Receita paga</th>
                <th className="px-4 py-2.5 text-right">Clientes</th>
                <th className="px-4 py-2.5 text-right">Cancel./faltas</th>
                <th className="px-4 py-2.5 text-right">Ocupação</th>
                <th className="px-4 py-2.5 text-right">Comissão*</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-800">
              {data.team.map((row) => (
                <tr key={row.professionalId}>
                  <td className="px-4 py-2.5 text-cream-100">{row.name}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-ink-200">
                    {row.completed}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-brass-300">
                    {formatCents(row.revenueCents)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-ink-200">
                    {row.uniqueClients}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-ink-300">
                    {row.canceled} / {row.noShows}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-ink-200">
                    {row.occupancyPercent}%
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-ink-400">
                    {(row.commissionedBps / 100).toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-ink-800 px-4 py-2 text-[0.6875rem] text-ink-500">
          * Percentual preparatório. Nenhum pagamento de comissão é calculado nesta fase.
        </p>
      </Card>

      {/* Serviços */}
      <Card className="overflow-hidden">
        <SectionHeader title="Receita por serviço" subtitle="Serviços concluídos no período" />
        {data.services.length === 0 ? (
          <p className="px-4 py-6 text-sm text-ink-400">Sem dados no período.</p>
        ) : (
          <ul className="divide-y divide-ink-800">
            {data.services.slice(0, 8).map((row) => (
              <li
                key={row.name}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
              >
                <span className="min-w-0 truncate text-cream-100">{row.name}</span>
                <span className="shrink-0 text-xs text-ink-400">
                  {row.count}× ·{" "}
                  <span className="font-mono text-brass-300">{formatCents(row.total)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Fidelidade */}
        <Card className="p-5">
          <SectionHeader
            title="Fidelidade"
            subtitle="Pontos e cartões no período"
            icon={Award}
            compact
          />
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <MiniInfo label="Pontos concedidos" value={String(data.loyalty.pointsIssued)} />
            <MiniInfo label="Pontos resgatados" value={String(data.loyalty.pointsRedeemed)} />
            <MiniInfo label="Estornos" value={String(data.loyalty.pointsReversed)} />
            <MiniInfo label="Selos emitidos" value={String(data.loyalty.stampsIssued)} />
            <MiniInfo label="Resgates pendentes" value={String(data.loyalty.pendingRedemptions)} />
            <MiniInfo label="Benefícios disponíveis" value={String(data.loyalty.availableStampRewards)} />
          </div>

          {data.loyalty.topCustomers.length > 0 ? (
            <div className="mt-4">
              <p className="text-xs uppercase tracking-wide text-ink-500">
                Maiores saldos
              </p>
              <ul className="mt-1.5 space-y-1 text-sm">
                {data.loyalty.topCustomers.map((customer) => (
                  <li key={customer.id} className="flex justify-between gap-2">
                    <span className="truncate text-ink-200">{customer.name}</span>
                    <span className="font-mono text-brass-300">{customer.points} pts</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>

        {/* Loja */}
        <Card className="p-5">
          <SectionHeader
            title="Loja"
            subtitle="Pedidos e estoque reservado"
            icon={Package}
            compact
          />
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <MiniInfo label="Pedidos" value={String(data.store.ordersTotal)} />
            <MiniInfo label="Receita paga" value={formatCents(data.store.revenueCents)} />
            <MiniInfo label="Em andamento" value={String(data.store.pendingOrders)} />
            <MiniInfo
              label="Reservas ativas"
              value={`${data.store.activeReservations} (${data.store.reservedQuantity})`}
            />
          </div>

          {data.store.topProducts.length > 0 ? (
            <div className="mt-4">
              <p className="text-xs uppercase tracking-wide text-ink-500">
                Produtos mais vendidos
              </p>
              <ul className="mt-1.5 space-y-1 text-sm">
                {data.store.topProducts.map((product) => (
                  <li key={product.name} className="flex justify-between gap-2">
                    <span className="truncate text-ink-200">{product.name}</span>
                    <span className="font-mono text-ink-300">
                      {product.quantity}× · {formatCents(product.totalCents)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
      </div>

      {/* Assinaturas */}
      <Card className="p-5">
        <SectionHeader
          title="Assinaturas"
          subtitle="Receita recorrente e inadimplência"
          icon={Crown}
          compact
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <MiniInfo label="Ativas" value={String(data.subscriptions.active)} />
          <MiniInfo label="MRR" value={formatCents(data.subscriptions.mrrCents)} />
          <MiniInfo label="Inadimplentes" value={String(data.subscriptions.overdue)} />
          <MiniInfo
            label="A receber atrasado"
            value={formatCents(data.subscriptions.overduePaymentsCents)}
          />
          <MiniInfo label="Usos no mês" value={String(data.subscriptions.usagesThisMonth)} />
        </div>

        {data.subscriptions.renewingSoon.length > 0 ? (
          <div className="mt-4">
            <p className="text-xs uppercase tracking-wide text-ink-500">
              Vencendo nos próximos 7 dias
            </p>
            <ul className="mt-1.5 divide-y divide-ink-800">
              {data.subscriptions.renewingSoon.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm"
                >
                  <span className="text-ink-200">
                    {row.customerName} · {row.planName}
                  </span>
                  <span className="font-mono text-xs text-ink-400">
                    {row.periodEnd.split("-").reverse().join("/")}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Card>
    </div>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof CircleDollarSign;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <p className="text-xs uppercase tracking-[0.14em] text-ink-400">{label}</p>
        <Icon className="size-4 text-ink-500" aria-hidden />
      </div>
      <p className="mt-2.5 font-display text-2xl text-cream-50">{value}</p>
      <p className="mt-0.5 text-xs text-ink-500">{hint}</p>
    </Card>
  );
}

function SectionHeader({
  title,
  subtitle,
  icon: Icon,
  compact,
}: {
  title: string;
  subtitle?: string;
  icon?: typeof CircleDollarSign;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-2",
        compact ? "" : "border-b border-ink-800 px-4 py-3",
      )}
    >
      <div>
        <h2 className="flex items-center gap-2 font-display text-lg text-cream-50">
          {Icon ? <Icon className="size-4 text-brass-400" aria-hidden /> : null}
          {title}
        </h2>
        {subtitle ? <p className="text-xs text-ink-400">{subtitle}</p> : null}
      </div>
    </div>
  );
}

function MiniInfo({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-ink-700 px-3 py-2">
      <p className="text-[0.625rem] uppercase tracking-wide text-ink-500">{label}</p>
      <p className="mt-0.5 font-display text-lg text-cream-50">{value}</p>
    </div>
  );
}
