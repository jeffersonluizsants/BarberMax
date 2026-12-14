import Link from "next/link";
import {
  CalendarPlus,
  Crown,
  Gift,
  Package,
  Scissors,
  ShoppingBag,
  Star,
} from "lucide-react";
import { redirect } from "next/navigation";
import { getAuthContext } from "@/server/auth/session";
import { defaultHomeFor, type Role } from "@/domain/permissions";
import { listCustomerAppointments } from "@/server/services/appointment-service";
import { getBusinessSettings } from "@/server/services/availability-service";
import { getWalletForUser } from "@/server/services/loyalty-service";
import { getClientSubscriptionView } from "@/server/services/subscription-service";
import { listCustomerOrders } from "@/server/services/store-service";
import {
  AppointmentActions,
  AppointmentCard,
} from "@/components/booking/appointment-card";
import { LogoutButton } from "@/components/layout/logout-button";

export const metadata = { title: "Minha conta" };

export default async function ClientAreaPage() {
  const context = await getAuthContext();
  if (!context) redirect("/login");

  const roles = context.user.roles as Role[];
  if (
    roles.includes("ADMIN") ||
    roles.includes("PROFESSIONAL") ||
    roles.includes("BARBER") ||
    roles.includes("RECEPTIONIST")
  ) {
    redirect(defaultHomeFor(roles));
  }

  const [upcoming, history, settings, wallet, subscriptionView, orders] =
    await Promise.all([
      listCustomerAppointments({ userId: context.user.id, scope: "upcoming" }),
      listCustomerAppointments({ userId: context.user.id, scope: "history", limit: 20 }),
      getBusinessSettings(),
      getWalletForUser(context.user.id),
      getClientSubscriptionView(context.user.id),
      listCustomerOrders(context.user.id),
    ]);

  const activeOrders = orders.filter(
    (order) => order.status !== "DELIVERED" && order.status !== "CANCELED",
  ).length;
  const availableStampRewards = wallet.stampRewards.filter(
    (reward) => reward.status === "AVAILABLE",
  ).length;

  return (
    <main className="mx-auto min-h-dvh w-full max-w-3xl px-5 py-8 sm:py-10">
      <header className="flex items-start justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-full border border-brass-500/40 bg-ink-900">
            <Scissors className="size-4 text-brass-400" aria-hidden />
          </span>
          <span className="font-display text-lg text-cream-50">
            Barber<span className="text-brass-400">Max</span>
          </span>
        </Link>

        <LogoutButton />
      </header>

      <section className="mt-9 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Minha conta</p>
          <h1 className="mt-2 font-display text-3xl text-cream-50">
            Olá, {context.user.name.split(" ")[0]}.
          </h1>
          <p className="mt-1.5 text-sm text-ink-300">{context.user.email}</p>
        </div>

        <Link
          href="/agendar"
          className="inline-flex items-center gap-2 rounded-md bg-brass-500 px-4 py-2.5 text-sm font-medium text-ink-950 transition hover:bg-brass-400"
        >
          <CalendarPlus className="size-4" aria-hidden />
          Novo agendamento
        </Link>
      </section>

      <section className="mt-7 grid gap-2 sm:grid-cols-2">
        <HubCard
          href="/minha-conta/fidelidade"
          icon={Star}
          label="Minha fidelidade"
          value={`${wallet.balance} ponto(s)`}
          hint={
            wallet.nextReward
              ? `${wallet.nextReward.missing} pts para ${wallet.nextReward.name}`
              : "Veja suas recompensas"
          }
        />
        <HubCard
          href="/minha-conta/cartao"
          icon={Gift}
          label="Meu cartão fidelidade"
          value={`${wallet.stampsInCycle}/${wallet.stampGoal}`}
          hint={
            availableStampRewards > 0
              ? `${availableStampRewards} benefício(s) disponível(is)`
              : "Complete os serviços e ganhe"
          }
        />
        <HubCard
          href="/minha-conta/recompensas"
          icon={Gift}
          label="Recompensas"
          value={`${wallet.rewards.length} opções`}
          hint="Resgatar com pontos"
        />
        <HubCard
          href="/minha-conta/loja"
          icon={ShoppingBag}
          label="Minha loja"
          value="Produtos"
          hint="Comprar e retirar na barbearia"
        />
        <HubCard
          href="/minha-conta/pedidos"
          icon={Package}
          label="Meus pedidos"
          value={`${activeOrders} em andamento`}
          hint="Acompanhar status e pagamento"
        />
        <HubCard
          href="/minha-conta/plano"
          icon={Crown}
          label="Meu plano"
          value={
            subscriptionView.subscription
              ? subscriptionView.subscription.planName
              : "Sem assinatura"
          }
          hint={
            subscriptionView.subscription
              ? `${subscriptionView.subscription.remaining} serviço(s) restantes`
              : "Conhecer planos mensais"
          }
        />
      </section>

      {/* Próximos */}
      <section className="mt-9">
        <h2 className="font-display text-xl text-cream-50">Próximos agendamentos</h2>

        {upcoming.length === 0 ? (
          <div className="mt-3 rounded-[var(--radius-card)] border border-dashed border-ink-700 bg-ink-900/50 p-6 text-center">
            <p className="text-sm text-ink-300">Nenhum agendamento marcado.</p>
            <Link
              href="/agendar"
              className="mt-2 inline-block text-sm text-brass-400 underline-offset-4 hover:underline"
            >
              Agendar agora
            </Link>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {upcoming.map((appointment) => (
              <div key={appointment.id}>
                <AppointmentCard appointment={appointment} timezone={settings.timezone} />
                <div className="px-5">
                  <AppointmentActions
                    appointment={appointment}
                    timezone={settings.timezone}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Histórico */}
      <section className="mt-10">
        <h2 className="font-display text-xl text-cream-50">Histórico</h2>

        {history.length === 0 ? (
          <p className="mt-3 text-sm text-ink-400">
            Seus atendimentos anteriores aparecerão aqui.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-ink-800 rounded-[var(--radius-card)] border border-ink-700 bg-ink-900">
            {history.map((appointment) => (
              <div
                key={appointment.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
              >
                <div className="min-w-0">
                  <p className="text-sm text-cream-100">{appointment.serviceName}</p>
                  <p className="text-xs text-ink-400">
                    {appointment.serviceDate.split("-").reverse().join("/")} ·{" "}
                    {appointment.professionalName}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm text-ink-300">
                    {new Intl.NumberFormat("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    }).format(appointment.priceCents / 100)}
                  </span>
                  <StatusBadgeInline status={appointment.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="mt-10 text-sm">
        <Link
          href="/trocar-senha"
          className="text-brass-400 underline-offset-4 hover:underline"
        >
          Alterar minha senha
        </Link>
      </p>
    </main>
  );
}

function HubCard({
  href,
  icon: Icon,
  label,
  value,
  hint,
}: {
  href: string;
  icon: typeof Star;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <Link
      href={href}
      className="flex items-start gap-3 rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 px-4 py-3.5 transition hover:border-brass-500/50 hover:bg-ink-800"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink-800 text-brass-400">
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-xs uppercase tracking-wide text-ink-500">
          {label}
        </span>
        <span className="mt-0.5 block truncate text-sm text-cream-100">{value}</span>
        <span className="block truncate text-xs text-ink-400">{hint}</span>
      </span>
    </Link>
  );
}

function StatusBadgeInline({ status }: { status: string }) {
  const labels: Record<string, string> = {
    PENDING: "Aguardando",
    CONFIRMED: "Confirmado",
    IN_PROGRESS: "Em atendimento",
    COMPLETED: "Concluído",
    CANCELED: "Cancelado",
    NO_SHOW: "Não compareceu",
    RESCHEDULED: "Reagendado",
  };
  return (
    <span className="text-xs text-ink-400">{labels[status] ?? status}</span>
  );
}
