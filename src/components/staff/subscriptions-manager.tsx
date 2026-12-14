"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarPlus,
  CheckCircle2,
  CircleDollarSign,
  Loader2,
  RotateCcw,
  Search,
  XCircle,
} from "lucide-react";
import type {
  SubscriptionPaymentRow,
  SubscriptionRow,
} from "@/server/services/subscription-service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/field";
import { Alert, Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { formatCents } from "@/lib/format";
import { PAYMENT_METHOD_LABEL } from "@/lib/validations/finance";
import { cn } from "@/lib/utils";

type ApiError = { error?: { message: string } };

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Aguardando confirmação",
  ACTIVE: "Ativa",
  OVERDUE: "Inadimplente",
  EXPIRED: "Vencida",
  CANCELED: "Cancelada",
};

const PAYMENT_LABEL: Record<string, string> = {
  PENDING: "Pendente",
  PAID: "Pago",
  OVERDUE: "Atrasado",
  REFUNDED: "Estornado",
};

const STATUS_FILTERS = [
  { value: "", label: "Todas" },
  { value: "ACTIVE", label: "Ativas" },
  { value: "OVERDUE", label: "Inadimplentes" },
  { value: "PENDING", label: "Aguardando confirmação" },
  { value: "EXPIRED", label: "Vencidas" },
  { value: "CANCELED", label: "Canceladas" },
];

export function SubscriptionsManager({ initial }: { initial: SubscriptionRow[] }) {
  const [rows, setRows] = useState(initial);
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<SubscriptionRow | null>(null);
  const [paying, setPaying] = useState<SubscriptionPaymentRow | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(
    async (filters?: { status?: string; q?: string }) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        const s = filters?.status ?? status;
        const q = filters?.q ?? query;
        if (s) params.set("status", s);
        if (q.trim()) params.set("q", q.trim());
        const response = await fetch(`/api/v1/admin/subscriptions?${params}`);
        if (response.ok) {
          const body = (await response.json()) as { subscriptions: SubscriptionRow[] };
          setRows(body.subscriptions);
        }
      } finally {
        setLoading(false);
      }
    },
    [status, query],
  );

  useEffect(() => {
    const timer = setTimeout(() => void load(), 300);
    return () => clearTimeout(timer);
  }, [load]);

  async function openDetail(id: string) {
    const response = await fetch(`/api/v1/admin/subscriptions/${id}`);
    if (!response.ok) return;
    const body = (await response.json()) as { subscription: SubscriptionRow };
    setSelected(body.subscription);
  }

  async function act(url: string, body: unknown, key: string) {
    setBusy(key);
    setFeedback(null);
    setError(null);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as { message?: string } & ApiError;

      if (!response.ok) {
        setError(payload.error?.message ?? "Não foi possível concluir.");
        return;
      }

      setFeedback(payload.message ?? "Assinatura atualizada.");
      setPaying(null);
      await load();
      if (selected) await openDetail(selected.id);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Recorrência</p>
          <h1 className="mt-1.5 font-display text-3xl text-cream-50">Assinaturas</h1>
          <p className="mt-1 text-sm text-ink-400">
            {rows.filter((row) => row.status === "ACTIVE").length} ativa(s) de{" "}
            {rows.length}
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

      <div className="mt-6 flex flex-wrap gap-2">
        <div className="relative min-w-52 flex-1">
          <Search
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-500"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por cliente ou plano"
            className="pl-9"
            aria-label="Buscar assinaturas"
          />
        </div>

        <Select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="w-52"
          aria-label="Filtrar status"
        >
          {STATUS_FILTERS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </Select>

        {loading ? (
          <Loader2 className="mt-2.5 size-4 animate-spin text-ink-500" aria-hidden />
        ) : null}
      </div>

      <Card className="mt-4 overflow-hidden">
        {rows.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-ink-400">
            Nenhuma assinatura encontrada.
          </p>
        ) : (
          <ul className="divide-y divide-ink-800">
            {rows.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  onClick={() => void openDetail(row.id)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-ink-800"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-cream-100">
                      {row.customer.name} · {row.planName}
                    </p>
                    <p className="text-xs text-ink-400">
                      {row.periodStart.split("-").reverse().join("/")} a{" "}
                      {row.periodEnd.split("-").reverse().join("/")} ·{" "}
                      {row.usedThisPeriod}/{row.includedServices} usados
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[0.6875rem]",
                        row.status === "ACTIVE" &&
                          "bg-[var(--color-status-confirmed)]/15 text-[var(--color-status-confirmed)]",
                        row.status === "OVERDUE" &&
                          "bg-[var(--color-status-canceled)]/15 text-[var(--color-status-canceled)]",
                        row.status === "PENDING" &&
                          "bg-brass-500/15 text-brass-300",
                        row.status === "CANCELED" && "bg-ink-800 text-ink-400",
                      )}
                    >
                      {STATUS_LABEL[row.status] ?? row.status}
                    </span>
                    <span className="rounded-full bg-ink-800 px-2 py-0.5 font-mono text-xs text-ink-300">
                      {formatCents(row.priceCents)}
                    </span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {selected ? (
        <SubscriptionDetailModal
          row={selected}
          busy={busy}
          onClose={() => setSelected(null)}
          onPay={(payment) => setPaying(payment)}
          onOverdue={(payment) => {
            if (!window.confirm("Marcar esta mensalidade como atrasada e suspender benefícios?")) return;
            void act(
              `/api/v1/admin/subscriptions/payments/${payment.id}/pay`,
              { action: "overdue" },
              `overdue-${payment.id}`,
            );
          }}
          onRefund={(payment) => {
            const reason = window.prompt("Motivo do estorno:") ?? "";
            if (reason.trim().length < 3) return;
            void act(
              `/api/v1/admin/subscriptions/payments/${payment.id}/pay`,
              { action: "refund", reason },
              `refund-${payment.id}`,
            );
          }}
          onRenew={() => {
            if (!window.confirm("Gerar a próxima mensalidade e iniciar novo período?")) return;
            void act(
              `/api/v1/admin/subscriptions/${selected.id}/renew`,
              {},
              "renew",
            );
          }}
          onCancel={() => {
            const reason = window.prompt("Motivo do cancelamento:") ?? "";
            void act(
              `/api/v1/admin/subscriptions/${selected.id}/cancel`,
              { reason },
              "cancel",
            );
          }}
        />
      ) : null}

      {paying ? (
        <PaymentModal
          payment={paying}
          busy={busy}
          onClose={() => setPaying(null)}
          onConfirm={(payload) => {
            if (!selected) return;
            void act(
              `/api/v1/admin/subscriptions/payments/${paying.id}/pay`,
              payload,
              `pay-${paying.id}`,
            );
          }}
        />
      ) : null}
    </div>
  );
}

function SubscriptionDetailModal({
  row,
  busy,
  onClose,
  onPay,
  onOverdue,
  onRefund,
  onRenew,
  onCancel,
}: {
  row: SubscriptionRow;
  busy: string | null;
  onClose: () => void;
  onPay: (payment: SubscriptionPaymentRow) => void;
  onOverdue: (payment: SubscriptionPaymentRow) => void;
  onRefund: (payment: SubscriptionPaymentRow) => void;
  onRenew: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      open
      onOpenChange={onClose}
      title={`${row.customer.name} · ${row.planName}`}
      description={`${row.customer.phone}${row.customer.email ? ` · ${row.customer.email}` : ""}`}
      size="lg"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Fechar
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <Info label="Status" value={STATUS_LABEL[row.status] ?? row.status} />
          <Info
            label="Período"
            value={`${row.periodStart.split("-").reverse().join("/")} – ${row.periodEnd.split("-").reverse().join("/")}`}
          />
          <Info
            label="Utilização"
            value={`${row.usedThisPeriod}/${row.includedServices}`}
          />
          <Info label="Restantes" value={String(row.remaining)} />
        </div>

        <div>
          <p className="text-sm font-medium text-cream-100">Mensalidades</p>
          <ul className="mt-2 divide-y divide-ink-800 rounded-md border border-ink-700">
            {row.payments.map((payment) => (
              <li
                key={payment.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
              >
                <div>
                  <p className="text-ink-100">
                    {payment.periodStart.split("-").reverse().join("/")} —{" "}
                    {formatCents(payment.amountCents)}
                  </p>
                  <p className="text-xs text-ink-400">
                    Vence {payment.dueDate.split("-").reverse().join("/")} ·{" "}
                    {PAYMENT_LABEL[payment.status] ?? payment.status}
                  </p>
                </div>

                <div className="flex gap-2">
                  {payment.status === "PENDING" || payment.status === "OVERDUE" ? (
                    <>
                      <Button
                        size="sm"
                        disabled={busy === `pay-${payment.id}`}
                        onClick={() => onPay(payment)}
                      >
                        <CircleDollarSign aria-hidden />
                        Receber
                      </Button>
                      {payment.status === "PENDING" ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy === `overdue-${payment.id}`}
                          onClick={() => onOverdue(payment)}
                        >
                          Atrasar
                        </Button>
                      ) : null}
                    </>
                  ) : null}

                  {payment.status === "PAID" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy === `refund-${payment.id}`}
                      onClick={() => onRefund(payment)}
                    >
                      <RotateCcw aria-hidden />
                      Estornar
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>

        {row.usages && row.usages.length > 0 ? (
          <div>
            <p className="text-sm font-medium text-cream-100">Serviços utilizados</p>
            <ul className="mt-2 divide-y divide-ink-800 rounded-md border border-ink-700">
              {row.usages.map((usage) => (
                <li
                  key={usage.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                >
                  <span className="text-ink-200">{usage.serviceName}</span>
                  <span className="text-xs text-ink-400">
                    {usage.appointmentDate.split("-").reverse().join("/")}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={busy === "renew" || row.status === "CANCELED"}
            onClick={onRenew}
          >
            <CalendarPlus aria-hidden />
            Renovar / próxima mensalidade
          </Button>

          <Button
            size="sm"
            variant="ghost"
            disabled={busy === "cancel" || row.status === "CANCELED"}
            onClick={onCancel}
          >
            <XCircle aria-hidden />
            Cancelar assinatura
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function PaymentModal({
  payment,
  busy,
  onClose,
  onConfirm,
}: {
  payment: SubscriptionPaymentRow;
  busy: string | null;
  onClose: () => void;
  onConfirm: (payload: {
    action: "pay";
    method: string;
    paidAt: string;
  }) => void;
}) {
  const [method, setMethod] = useState("CASH");
  const [paidAt, setPaidAt] = useState(new Date().toISOString().slice(0, 10));
  const [localBusy, setLocalBusy] = useState(false);

  useEffect(() => {
    if (busy === null) setLocalBusy(false);
  }, [busy]);

  return (
    <Modal
      open
      onOpenChange={onClose}
      title="Confirmar mensalidade"
      description={`${payment.periodStart.split("-").reverse().join("/")} · ${formatCents(payment.amountCents)}`}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={localBusy}>
            Voltar
          </Button>
          <Button
            disabled={localBusy}
            onClick={() => {
              setLocalBusy(true);
              onConfirm({ action: "pay", method, paidAt });
            }}
          >
            {localBusy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Confirmar pagamento
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <FormField label="Forma de pagamento" htmlFor="sub-method">
          <Select
            id="sub-method"
            value={method}
            onChange={(event) => setMethod(event.target.value)}
          >
            {Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>

        <FormField label="Data do pagamento" htmlFor="sub-date">
          <Input
            id="sub-date"
            type="date"
            value={paidAt}
            onChange={(event) => setPaidAt(event.target.value)}
          />
        </FormField>

        <p className="text-xs text-ink-500">
          A receita é lançada uma única vez por mensalidade. Benefícios são
          reativados se o período ainda estiver vigente.
        </p>
      </div>
    </Modal>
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
