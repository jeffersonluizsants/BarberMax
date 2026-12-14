import Link from "next/link";
import {
  AlertTriangle,
  Award,
  CalendarDays,
  Crown,
  Package,
  ShieldCheck,
  ShoppingBag,
  Users,
  Wallet,
} from "lucide-react";
import { requirePagePermission } from "@/server/auth/guards";
import { getPlatformOverview } from "@/server/services/user-admin-service";
import { getDashboardAlerts } from "@/server/services/report-service";
import { formatCents } from "@/lib/format";

export const metadata = { title: "Administração" };

export default async function AdminDashboardPage() {
  await requirePagePermission("platform:admin");

  const overview = await getPlatformOverview();
  const alerts = await getDashboardAlerts();

  const cards = [
    {
      label: "Usuários ativos",
      value: String(overview.users.active),
      hint: `${overview.users.total} no total · ${overview.users.admins} admin(s)`,
      icon: Users,
      href: "/admin/usuarios",
    },
    {
      label: "Clientes",
      value: String(overview.customers),
      hint: "sem dados anonimizados",
      icon: Users,
      href: "/admin/usuarios",
    },
    {
      label: "Atendimentos",
      value: String(overview.appointments.total),
      hint: `${overview.appointments.completed} concluído(s) · ${overview.appointments.upcoming} em aberto`,
      icon: CalendarDays,
      href: "/painel/agenda",
    },
    {
      label: "Pedidos em andamento",
      value: String(alerts.pendingOrders),
      hint: "loja · operação pendente",
      icon: ShoppingBag,
      href: "/admin/pedidos",
    },
    {
      label: "Assinaturas ativas",
      value: String(alerts.activeSubscriptions),
      hint:
        alerts.overdueSubscriptions > 0
          ? `${alerts.overdueSubscriptions} inadimplente(s)`
          : "sem inadimplência",
      icon: Crown,
      href: "/admin/assinaturas",
    },
    {
      label: "Resgates a validar",
      value: String(alerts.pendingRedemptions),
      hint: `${alerts.availableStampRewards} benefício(s) do cartão`,
      icon: Award,
      href: "/admin/fidelidade",
    },
    {
      label: "Recebido",
      value: formatCents(overview.finance.receivedCents),
      hint: `${formatCents(overview.finance.pendingCents)} pendente`,
      icon: Wallet,
      href: "/painel/financeiro",
    },
    {
      label: "Produtos",
      value: String(overview.stock.products),
      hint:
        overview.stock.lowStock > 0
          ? `${overview.stock.lowStock} abaixo do mínimo`
          : "estoque saudável",
      icon: Package,
      href: "/painel/estoque",
    },
    {
      label: "Auditoria 24h",
      value: String(overview.audit.last24h),
      hint: "ações registradas",
      icon: ShieldCheck,
      href: "/admin/auditoria",
    },
  ];

  return (
    <div>
      <div>
        <p className="label-eyebrow">Plataforma</p>
        <h1 className="mt-1.5 font-display text-3xl text-cream-50">Administração</h1>
        <p className="mt-1 text-sm text-ink-400">
          Visão global do sistema, usuários e trilha de auditoria.
        </p>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              href={card.href}
              className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-5 transition hover:border-brass-500/40"
            >
              <div className="flex items-start justify-between">
                <p className="text-xs uppercase tracking-[0.14em] text-ink-400">
                  {card.label}
                </p>
                <Icon className="size-4 text-ink-500" aria-hidden />
              </div>
              <p className="mt-2.5 font-display text-2xl text-cream-50">{card.value}</p>
              <p className="mt-0.5 text-xs text-ink-500">{card.hint}</p>
            </Link>
          );
        })}
      </div>

      {overview.stock.lowStock > 0 ? (
        <div className="mt-5 flex items-start gap-3 rounded-[var(--radius-card)] border border-[var(--color-status-pending)]/40 bg-[var(--color-status-pending)]/5 p-4">
          <AlertTriangle
            className="mt-0.5 size-4 shrink-0 text-[var(--color-status-pending)]"
            aria-hidden
          />
          <div>
            <p className="text-sm text-cream-100">
              {overview.stock.lowStock} produto(s) abaixo do estoque mínimo
            </p>
            <Link
              href="/painel/estoque"
              className="mt-1 inline-block text-xs text-brass-400 underline-offset-4 hover:underline"
            >
              Revisar estoque
            </Link>
          </div>
        </div>
      ) : null}

      <div className="mt-6 rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-5">
        <h2 className="font-display text-lg text-cream-50">Separação de perfis ativa</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-300">
          O administrador master tem acesso total, mas continua sujeito às mesmas
          regras de negócio: não vê senhas, não apaga lançamentos financeiros e
          toda alteração sensível fica registrada na auditoria com autor, data e
          diferença dos dados.
        </p>
        <div className="mt-3 flex flex-wrap gap-3 text-xs">
          <Link href="/admin/usuarios" className="text-brass-400 underline-offset-4 hover:underline">
            Gerenciar usuários
          </Link>
          <Link href="/admin/auditoria" className="text-brass-400 underline-offset-4 hover:underline">
            Ver auditoria
          </Link>
          <Link href="/painel" className="text-brass-400 underline-offset-4 hover:underline">
            Abrir painel operacional
          </Link>
        </div>
      </div>
    </div>
  );
}
