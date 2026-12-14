"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Award,
  CheckCircle2,
  Gift,
  Loader2,
  Search,
  Star,
  XCircle,
} from "lucide-react";
import type {
  LoyaltyCustomerRow,
  WalletView,
} from "@/server/services/loyalty-service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Alert, Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type CustomerDetail = WalletView & {
  customer: { id: string; name: string; phone: string; email: string | null };
  completedAppointments: number;
  paidAppointments: number;
};

type ApiError = { error?: { message: string } };

const REDEMPTION_STATUS: Record<string, string> = {
  PENDING: "Pendente",
  DELIVERED: "Entregue",
  CANCELED: "Cancelado",
};

export function LoyaltyManager({ initial }: { initial: LoyaltyCustomerRow[] }) {
  const [customers, setCustomers] = useState(initial);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<CustomerDetail | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const search = useCallback(async (value: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (value.trim()) params.set("q", value.trim());
      const response = await fetch(
        `/api/v1/admin/loyalty/customers?${params.toString()}`,
      );
      if (response.ok) {
        const body = (await response.json()) as { customers: LoyaltyCustomerRow[] };
        setCustomers(body.customers);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void search(query), 300);
    return () => clearTimeout(timer);
  }, [query, search]);

  async function openDetail(customerId: string) {
    setError(null);
    const response = await fetch(`/api/v1/admin/loyalty/customers/${customerId}`);
    if (!response.ok) return;
    const body = (await response.json()) as { customer: CustomerDetail };
    setSelected(body.customer);
  }

  async function refreshDetail(customerId: string) {
    const [detailResponse] = await Promise.all([
      fetch(`/api/v1/admin/loyalty/customers/${customerId}`),
      search(query),
    ]);
    if (detailResponse.ok) {
      const body = (await detailResponse.json()) as { customer: CustomerDetail };
      setSelected(body.customer);
    }
  }

  async function act(
    url: string,
    body: unknown,
    successMessage: string,
    key: string,
  ) {
    setBusy(key);
    setFeedback(null);
    setError(null);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body === null ? undefined : JSON.stringify(body),
      });
      const payload = (await response.json()) as { message?: string } & ApiError;

      if (!response.ok) {
        setError(payload.error?.message ?? "Não foi possível concluir.");
        return;
      }

      setFeedback(payload.message ?? successMessage);
      if (selected) await refreshDetail(selected.customerId);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Relacionamento</p>
          <h1 className="mt-1.5 font-display text-3xl text-cream-50">
            Fidelidade e recompensas
          </h1>
          <p className="mt-1 text-sm text-ink-400">
            {customers.length} cliente(s) · pontos, selos e resgates a validar
          </p>
        </div>
      </div>

      {feedback ? (
        <div className="mt-4">
          <Alert variant="success">{feedback}</Alert>
        </div>
      ) : null}
      {error ? (
        <div className="mt-4">
          <Alert variant="error">{error}</Alert>
        </div>
      ) : null}

      <div className="relative mt-6">
        <Search
          className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-500"
          aria-hidden
        />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar cliente por nome, telefone ou e-mail"
          className="pl-9"
          aria-label="Buscar cliente"
        />
        {loading ? (
          <Loader2
            className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-ink-500"
            aria-hidden
          />
        ) : null}
      </div>

      <Card className="mt-4 overflow-hidden">
        {customers.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-ink-400">
            Nenhum cliente encontrado.
          </p>
        ) : (
          <ul className="divide-y divide-ink-800">
            {customers.map((customer) => (
              <li key={customer.id}>
                <button
                  type="button"
                  onClick={() => void openDetail(customer.id)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-ink-800"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm text-cream-100">{customer.name}</p>
                    <p className="truncate text-xs text-ink-400">
                      {customer.phone}
                      {customer.email ? ` · ${customer.email}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-full bg-brass-500/15 px-2 py-0.5 font-mono text-brass-300">
                      <Star className="size-3" aria-hidden />
                      {customer.points}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-ink-800 px-2 py-0.5 text-ink-300">
                      <Award className="size-3" aria-hidden />
                      {customer.stampsInCycle}/{customer.stampGoal}
                    </span>
                    {customer.availableStampRewards > 0 ? (
                      <span className="rounded-full bg-[var(--color-status-confirmed)]/15 px-2 py-0.5 text-[var(--color-status-confirmed)]">
                        {customer.availableStampRewards} benefício(s)
                      </span>
                    ) : null}
                    {customer.pendingRedemptions > 0 ? (
                      <span className="rounded-full bg-[var(--color-status-pending)]/15 px-2 py-0.5 text-[var(--color-status-pending)]">
                        {customer.pendingRedemptions} resgate(s)
                      </span>
                    ) : null}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {selected ? (
        <CustomerLoyaltyModal
          detail={selected}
          busy={busy}
          onClose={() => setSelected(null)}
          onDeliver={(id) =>
            void act(
              `/api/v1/admin/loyalty/redemptions/${id}/deliver`,
              {},
              "Resgate entregue.",
              `deliver-${id}`,
            )
          }
          onCancel={(id) => {
            const reason = window.prompt("Motivo do cancelamento (opcional):") ?? null;
            void act(
              `/api/v1/admin/loyalty/redemptions/${id}/cancel`,
              { reason },
              "Resgate cancelado.",
              `cancel-${id}`,
            );
          }}
          onUseStamp={(id) => {
            if (!window.confirm("Registrar este benefício como utilizado agora?")) return;
            void act(
              `/api/v1/admin/loyalty/stamp-rewards/${id}/use`,
              {},
              "Benefício utilizado.",
              `stamp-${id}`,
            );
          }}
        />
      ) : null}
    </div>
  );
}

function CustomerLoyaltyModal({
  detail,
  busy,
  onClose,
  onDeliver,
  onCancel,
  onUseStamp,
}: {
  detail: CustomerDetail;
  busy: string | null;
  onClose: () => void;
  onDeliver: (id: string) => void;
  onCancel: (id: string) => void;
  onUseStamp: (id: string) => void;
}) {
  const pending = detail.redemptions.filter((row) => row.status === "PENDING");
  const availableStamps = detail.stampRewards.filter(
    (row) => row.status === "AVAILABLE",
  );

  return (
    <Modal
      open
      onOpenChange={onClose}
      title={detail.customer.name}
      description={`${detail.customer.phone} · ${detail.customer.email ?? "sem e-mail"}`}
      size="lg"
    >
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-2 text-center">
          <MiniStat label="Saldo" value={`${detail.balance} pts`} highlight />
          <MiniStat label="Acumulado" value={`${detail.earned}`} />
          <MiniStat label="Utilizado" value={`${detail.redeemed}`} />
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm">
          <Info
            label="Cartão atual"
            value={`${detail.stampsInCycle}/${detail.stampGoal} serviços`}
          />
          <Info
            label="Atendimentos"
            value={`${detail.completedAppointments} concluídos · ${detail.paidAppointments} pagos`}
          />
        </div>

        <section>
          <h3 className="flex items-center gap-2 text-sm font-medium text-cream-100">
            <Gift className="size-4 text-brass-400" aria-hidden />
            Resgates pendentes ({pending.length})
          </h3>
          {pending.length === 0 ? (
            <p className="mt-1 text-sm text-ink-400">Nenhum resgate a validar.</p>
          ) : (
            <ul className="mt-2 divide-y divide-ink-800 rounded-md border border-ink-700">
              {pending.map((redemption) => (
                <li
                  key={redemption.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                >
                  <div>
                    <p className="text-cream-100">{redemption.rewardName}</p>
                    <p className="font-mono text-xs text-ink-400">
                      {redemption.code} · {redemption.pointsCost} pts
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      disabled={busy === `deliver-${redemption.id}`}
                      onClick={() => onDeliver(redemption.id)}
                    >
                      {busy === `deliver-${redemption.id}` ? (
                        <Loader2 className="animate-spin" aria-hidden />
                      ) : (
                        <CheckCircle2 aria-hidden />
                      )}
                      Entregar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy === `cancel-${redemption.id}`}
                      onClick={() => onCancel(redemption.id)}
                    >
                      <XCircle aria-hidden />
                      Cancelar
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="flex items-center gap-2 text-sm font-medium text-cream-100">
            <Award className="size-4 text-brass-400" aria-hidden />
            Benefícios do cartão ({availableStamps.length})
          </h3>
          {availableStamps.length === 0 ? (
            <p className="mt-1 text-sm text-ink-400">
              Nenhum benefício disponível.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-ink-800 rounded-md border border-ink-700">
              {availableStamps.map((stamp) => (
                <li
                  key={stamp.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                >
                  <div>
                    <p className="text-cream-100">{stamp.label}</p>
                    <p className="text-xs text-ink-400">
                      Ciclo {stamp.cycleNumber} ·{" "}
                      {new Date(stamp.issuedAt).toLocaleDateString("pt-BR")}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy === `stamp-${stamp.id}`}
                    onClick={() => onUseStamp(stamp.id)}
                  >
                    {busy === `stamp-${stamp.id}` ? (
                      <Loader2 className="animate-spin" aria-hidden />
                    ) : null}
                    Usar benefício
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="text-sm font-medium text-cream-100">Histórico de resgates</h3>
          {detail.redemptions.length === 0 ? (
            <p className="mt-1 text-sm text-ink-400">Nenhum resgate registrado.</p>
          ) : (
            <ul className="mt-2 divide-y divide-ink-800 rounded-md border border-ink-700">
              {detail.redemptions.map((redemption) => (
                <li
                  key={redemption.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                >
                  <span className="min-w-0 truncate text-ink-200">
                    {redemption.rewardName}
                  </span>
                  <span
                    className={cn(
                      "text-xs",
                      redemption.status === "PENDING" && "text-brass-300",
                      redemption.status === "DELIVERED" &&
                        "text-[var(--color-status-confirmed)]",
                      redemption.status === "CANCELED" && "text-ink-500",
                    )}
                  >
                    {REDEMPTION_STATUS[redemption.status] ?? redemption.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  );
}

function MiniStat({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-md border border-ink-700 px-2 py-2.5",
        highlight && "border-brass-500/40 bg-brass-500/5",
      )}
    >
      <p className="text-[0.625rem] uppercase tracking-wide text-ink-500">{label}</p>
      <p
        className={cn(
          "mt-0.5 font-display text-lg",
          highlight ? "text-brass-300" : "text-cream-50",
        )}
      >
        {value}
      </p>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-ink-500">{label}</p>
      <p className="text-cream-100">{value}</p>
    </div>
  );
}
