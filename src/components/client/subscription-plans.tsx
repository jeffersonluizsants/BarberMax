"use client";

import { useState } from "react";
import { Check, Crown, Loader2, Sparkles } from "lucide-react";
import type {
  ClientSubscriptionView,
  SubscriptionRow,
} from "@/server/services/subscription-service";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/card";
import { formatCents } from "@/lib/format";
import { cn } from "@/lib/utils";

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Aguardando confirmação",
  ACTIVE: "Ativa",
  OVERDUE: "Pagamento atrasado",
  EXPIRED: "Vencida",
  CANCELED: "Cancelada",
};

const PAYMENT_LABEL: Record<string, string> = {
  PENDING: "Pendente",
  PAID: "Pago",
  OVERDUE: "Atrasado",
  REFUNDED: "Estornado",
};

export function SubscriptionPlans({ initial }: { initial: ClientSubscriptionView }) {
  const [view, setView] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const response = await fetch("/api/v1/subscriptions/me");
    if (response.ok) {
      const body = (await response.json()) as ClientSubscriptionView;
      setView(body);
    }
  }

  async function request(planId: string) {
    if (!window.confirm("Solicitar esta assinatura? A mensalidade será confirmada pela barbearia.")) {
      return;
    }
    setBusy(planId);
    setFeedback(null);
    setError(null);
    try {
      const response = await fetch("/api/v1/subscriptions/me/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const body = (await response.json()) as {
        message?: string;
        error?: { message: string };
      };
      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível solicitar.");
        return;
      }
      setFeedback(body.message ?? "Assinatura solicitada.");
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    if (!window.confirm("Cancelar sua assinatura? Os benefícios param imediatamente.")) {
      return;
    }
    setBusy("cancel");
    setFeedback(null);
    setError(null);
    try {
      const response = await fetch("/api/v1/subscriptions/me/cancel", { method: "POST" });
      const body = (await response.json()) as {
        message?: string;
        error?: { message: string };
      };
      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível cancelar.");
        return;
      }
      setFeedback(body.message ?? "Assinatura cancelada.");
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  const current = view.subscription;

  return (
    <div className="space-y-8">
      {feedback ? <Alert variant="success">{feedback}</Alert> : null}
      {error ? <Alert variant="error">{error}</Alert> : null}

      {current ? (
        <CurrentSubscription
          subscription={current}
          busy={busy}
          onCancel={() => void cancel()}
        />
      ) : (
        <Card className="p-5">
          <p className="label-eyebrow">Meu plano</p>
          <p className="mt-1 text-lg text-cream-50">Você ainda não assina.</p>
          <p className="mt-1 text-sm text-ink-400">
            Escolha um plano abaixo e solicite. A barbearia confirma o pagamento
            e libera os benefícios.
          </p>
        </Card>
      )}

      <section>
        <h2 className="flex items-center gap-2 font-display text-xl text-cream-50">
          <Crown className="size-5 text-brass-400" aria-hidden />
          Planos disponíveis
        </h2>

        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {view.plans.map((plan) => (
            <Card key={plan.id} className="flex flex-col p-5">
              <p className="font-display text-lg text-cream-50">{plan.name}</p>
              <p className="mt-1 font-mono text-xl text-brass-300">
                {formatCents(plan.priceCents)}
                <span className="text-xs text-ink-400">/mês</span>
              </p>

              {plan.description ? (
                <p className="mt-2 text-xs text-ink-400">{plan.description}</p>
              ) : null}

              <ul className="mt-3 space-y-1.5 text-xs text-ink-300">
                <li className="flex items-start gap-1.5">
                  <Check className="mt-0.5 size-3.5 shrink-0 text-brass-400" aria-hidden />
                  {plan.includedServices} serviços inclusos por mês
                </li>
                {plan.priorityBooking ? (
                  <li className="flex items-start gap-1.5">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-brass-400" aria-hidden />
                    Agendamento prioritário
                  </li>
                ) : null}
                {plan.productDiscountPercentBps > 0 ? (
                  <li className="flex items-start gap-1.5">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-brass-400" aria-hidden />
                    {plan.productDiscountPercentBps / 100}% em produtos selecionados
                  </li>
                ) : null}
                {plan.benefits.map((benefit) => (
                  <li key={benefit} className="flex items-start gap-1.5">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-brass-400" aria-hidden />
                    {benefit}
                  </li>
                ))}
              </ul>

              <div className="mt-auto pt-4">
                <Button
                  className="w-full"
                  disabled={Boolean(current) || busy === plan.id}
                  onClick={() => void request(plan.id)}
                >
                  {busy === plan.id ? (
                    <Loader2 className="animate-spin" aria-hidden />
                  ) : null}
                  {current ? "Já possui assinatura" : "Solicitar plano"}
                </Button>
              </div>
            </Card>
          ))}

          {view.plans.length === 0 ? (
            <p className="text-sm text-ink-400">Nenhum plano ativo no momento.</p>
          ) : null}
        </div>
      </section>

      {view.history.length > 0 ? (
        <section>
          <h2 className="font-display text-lg text-cream-50">Histórico de assinaturas</h2>
          <ul className="mt-2 divide-y divide-ink-800 rounded-[var(--radius-card)] border border-ink-700 bg-ink-900">
            {view.history.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
              >
                <span className="text-cream-100">{row.planName}</span>
                <span className="text-xs text-ink-400">
                  {row.periodStart.split("-").reverse().join("/")} a{" "}
                  {row.periodEnd.split("-").reverse().join("/")} ·{" "}
                  {STATUS_LABEL[row.status] ?? row.status}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function CurrentSubscription({
  subscription,
  busy,
  onCancel,
}: {
  subscription: SubscriptionRow;
  busy: string | null;
  onCancel: () => void;
}) {
  const percent = Math.min(
    100,
    Math.round(
      (subscription.usedThisPeriod / Math.max(1, subscription.includedServices)) * 100,
    ),
  );
  const active = ["PENDING", "ACTIVE", "OVERDUE"].includes(subscription.status);

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-ink-800 bg-gradient-to-br from-brass-500/15 to-transparent px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="label-eyebrow">Meu plano</p>
            <p className="mt-1 font-display text-xl text-cream-50">
              {subscription.planName}
            </p>
            <p className="text-sm text-ink-400">
              {subscription.periodStart.split("-").reverse().join("/")} a{" "}
              {subscription.periodEnd.split("-").reverse().join("/")}
            </p>
          </div>
          <span
            className={cn(
              "rounded-full px-2.5 py-1 text-xs",
              subscription.status === "ACTIVE" &&
                "bg-[var(--color-status-confirmed)]/15 text-[var(--color-status-confirmed)]",
              subscription.status === "OVERDUE" &&
                "bg-[var(--color-status-canceled)]/15 text-[var(--color-status-canceled)]",
              subscription.status === "PENDING" && "bg-brass-500/15 text-brass-300",
              subscription.status === "CANCELED" && "bg-ink-800 text-ink-400",
            )}
          >
            {STATUS_LABEL[subscription.status] ?? subscription.status}
          </span>
        </div>
      </div>

      <div className="space-y-4 p-5">
        <div>
          <div className="flex items-end justify-between gap-3">
            <p className="text-sm text-ink-300">
              <strong className="text-cream-50">{subscription.remaining}</strong> de{" "}
              {subscription.includedServices} serviço(s) disponíveis
            </p>
            <span className="font-mono text-xs text-ink-400">
              {subscription.usedThisPeriod} utilizados
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-800">
            <div
              className="h-full rounded-full bg-brass-500"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>

        {subscription.status === "OVERDUE" ? (
          <Alert variant="error">
            Mensalidade atrasada. Regularize na barbearia para voltar a usar os
            benefícios.
          </Alert>
        ) : null}

        <div>
          <p className="text-sm font-medium text-cream-100">Mensalidades</p>
          <ul className="mt-2 divide-y divide-ink-800 rounded-md border border-ink-700">
            {subscription.payments.map((payment) => (
              <li
                key={payment.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
              >
                <span className="text-ink-200">
                  {payment.periodStart.split("-").reverse().join("/")} —{" "}
                  {formatCents(payment.amountCents)}
                </span>
                <span
                  className={cn(
                    "text-xs",
                    payment.status === "PAID" &&
                      "text-[var(--color-status-confirmed)]",
                    payment.status === "PENDING" && "text-brass-300",
                    payment.status === "OVERDUE" &&
                      "text-[var(--color-status-canceled)]",
                    payment.status === "REFUNDED" && "text-ink-500",
                  )}
                >
                  {PAYMENT_LABEL[payment.status] ?? payment.status}
                  {payment.dueDate
                    ? ` · vence ${payment.dueDate.split("-").reverse().join("/")}`
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {subscription.usages && subscription.usages.length > 0 ? (
          <div>
            <p className="text-sm font-medium text-cream-100">Serviços utilizados</p>
            <ul className="mt-2 space-y-1 text-xs text-ink-400">
              {subscription.usages.map((usage) => (
                <li key={usage.id}>
                  {usage.appointmentDate.split("-").reverse().join("/")} ·{" "}
                  {usage.serviceName}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {active ? (
          <div className="flex justify-end">
            <Button
              variant="ghost"
              disabled={busy === "cancel"}
              onClick={onCancel}
            >
              {busy === "cancel" ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <Sparkles aria-hidden />
              )}
              Cancelar assinatura
            </Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
