"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  CircleDollarSign,
  Loader2,
  PackageCheck,
  RotateCcw,
  Search,
  XCircle,
} from "lucide-react";
import type { OrderView } from "@/server/services/store-service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/field";
import { Alert, Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { formatCents } from "@/lib/format";
import { PAYMENT_METHOD_LABEL } from "@/lib/validations/finance";
import { cn } from "@/lib/utils";
import {
  ORDER_PAYMENT_LABEL,
  ORDER_STATUS_LABEL,
} from "@/components/client/customer-orders";

type ApiError = { error?: { message: string } };

const STATUS_FILTERS = [
  { value: "", label: "Todos os status" },
  { value: "RECEIVED", label: "Recebidos" },
  { value: "AWAITING_CONFIRMATION", label: "Aguardando confirmação" },
  { value: "PREPARING", label: "Em separação" },
  { value: "READY", label: "Prontos" },
  { value: "DELIVERED", label: "Entregues" },
  { value: "CANCELED", label: "Cancelados" },
];

const PAYMENT_FILTERS = [
  { value: "", label: "Todos os pagamentos" },
  { value: "PENDING", label: "Pendente" },
  { value: "PAID", label: "Pago" },
  { value: "OVERDUE", label: "Atrasado" },
  { value: "REFUNDED", label: "Estornado" },
];

export function OrdersManager({ initial }: { initial: OrderView[] }) {
  const [orders, setOrders] = useState(initial);
  const [status, setStatus] = useState("");
  const [payment, setPayment] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<OrderView | null>(null);
  const [paying, setPaying] = useState<OrderView | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(
    async (filters?: { status?: string; payment?: string; q?: string }) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        const s = filters?.status ?? status;
        const p = filters?.payment ?? payment;
        const q = filters?.q ?? query;
        if (s) params.set("status", s);
        if (p) params.set("payment", p);
        if (q.trim()) params.set("q", q.trim());

        const response = await fetch(`/api/v1/admin/orders?${params.toString()}`);
        if (response.ok) {
          const body = (await response.json()) as { orders: OrderView[] };
          setOrders(body.orders);
        }
      } finally {
        setLoading(false);
      }
    },
    [status, payment, query],
  );

  useEffect(() => {
    const timer = setTimeout(() => void load(), 300);
    return () => clearTimeout(timer);
  }, [load]);

  async function act(
    orderId: string,
    path: "status" | "payment",
    body: unknown,
    key: string,
  ) {
    setBusy(key);
    setFeedback(null);
    setError(null);
    try {
      const response = await fetch(`/api/v1/admin/orders/${orderId}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as { message?: string } & ApiError;

      if (!response.ok) {
        setError(payload.error?.message ?? "Não foi possível concluir.");
        return;
      }

      setFeedback(payload.message ?? "Pedido atualizado.");
      setPaying(null);

      await load();
      if (selected) {
        const refreshed = await fetch(`/api/v1/admin/orders?q=${selected.code}`);
        if (refreshed.ok) {
          const data = (await refreshed.json()) as { orders: OrderView[] };
          setSelected(data.orders.find((row) => row.id === selected.id) ?? null);
        }
      }
    } finally {
      setBusy(null);
    }
  }

  const pendingCount = orders.filter(
    (order) => order.status !== "DELIVERED" && order.status !== "CANCELED",
  ).length;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Loja</p>
          <h1 className="mt-1.5 font-display text-3xl text-cream-50">
            Pedidos da loja
          </h1>
          <p className="mt-1 text-sm text-ink-400">
            {orders.length} pedido(s) · {pendingCount} em andamento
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
            placeholder="Buscar por cliente, código ou número"
            className="pl-9"
            aria-label="Buscar pedidos"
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

        <Select
          value={payment}
          onChange={(event) => setPayment(event.target.value)}
          className="w-52"
          aria-label="Filtrar pagamento"
        >
          {PAYMENT_FILTERS.map((item) => (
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
        {orders.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-ink-400">
            Nenhum pedido encontrado.
          </p>
        ) : (
          <ul className="divide-y divide-ink-800">
            {orders.map((order) => (
              <li key={order.id}>
                <button
                  type="button"
                  onClick={() => setSelected(order)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-ink-800"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-cream-100">
                      {order.numberLabel} · {order.customer.name}
                    </p>
                    <p className="text-xs text-ink-400">
                      {order.items.length} item(ns) ·{" "}
                      {formatCents(order.totalCents)} ·{" "}
                      {new Date(order.createdAt).toLocaleString("pt-BR")}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Pill text={ORDER_STATUS_LABEL[order.status] ?? order.status} tone={statusTone(order.status)} />
                    <Pill
                      text={ORDER_PAYMENT_LABEL[order.paymentStatus] ?? order.paymentStatus}
                      tone={paymentTone(order.paymentStatus)}
                    />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {selected ? (
        <OrderDetailModal
          order={selected}
          busy={busy}
          onClose={() => setSelected(null)}
          onStatus={(action, reason) =>
            void act(selected.id, "status", { action, reason }, `status-${action}`)
          }
          onOpenPayment={() => setPaying(selected)}
        />
      ) : null}

      {paying ? (
        <PaymentModal
          order={paying}
          busy={busy}
          onClose={() => setPaying(null)}
          onConfirm={(payload) => void act(paying.id, "payment", payload, "payment-pay")}
          onRefund={() => {
            const reason = window.prompt("Motivo do estorno:") ?? "";
            if (reason.trim().length < 3) return;
            void act(paying.id, "payment", { action: "refund", reason }, "payment-refund");
          }}
          onOverdue={() =>
            void act(paying.id, "payment", { action: "overdue" }, "payment-overdue")
          }
        />
      ) : null}
    </div>
  );
}

function OrderDetailModal({
  order,
  busy,
  onClose,
  onStatus,
  onOpenPayment,
}: {
  order: OrderView;
  busy: string | null;
  onClose: () => void;
  onStatus: (action: string, reason?: string | null) => void;
  onOpenPayment: () => void;
}) {
  const active =
    order.status !== "DELIVERED" && order.status !== "CANCELED";
  const canPrepare =
    order.status === "RECEIVED" || order.status === "AWAITING_CONFIRMATION";
  const canReady = order.status === "PREPARING";
  const canDeliver = order.status === "READY" || order.status === "PREPARING";
  const canAcknowledge = order.status === "RECEIVED";
  const payPending = order.paymentStatus === "PENDING" || order.paymentStatus === "OVERDUE";

  return (
    <Modal
      open
      onOpenChange={onClose}
      title={`Pedido ${order.numberLabel}`}
      description={`${order.customer.name} · ${order.customer.phone}`}
      size="lg"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Fechar
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <Info label="Código" value={order.code} />
          <Info label="Status" value={ORDER_STATUS_LABEL[order.status] ?? order.status} />
          <Info
            label="Pagamento"
            value={ORDER_PAYMENT_LABEL[order.paymentStatus] ?? order.paymentStatus}
          />
          <Info
            label="Recebimento"
            value={
              order.fulfillment === "PICKUP"
                ? "Retirada"
                : order.fulfillment === "WITH_APPOINTMENT"
                  ? "Com atendimento"
                  : "Outro"
            }
          />
        </div>

        {order.reservationExpiresAt && active ? (
          <p className="text-xs text-ink-400">
            Reserva válida até{" "}
            {new Date(order.reservationExpiresAt).toLocaleString("pt-BR")}.
          </p>
        ) : null}

        <ul className="divide-y divide-ink-800 rounded-md border border-ink-700">
          {order.items.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
            >
              <span className="min-w-0 truncate text-cream-100">
                {item.quantity}× {item.name}
                <span className="ml-1 text-xs text-ink-500">({item.sku})</span>
              </span>
              <span className="text-ink-300">{formatCents(item.lineTotalCents)}</span>
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-between text-sm">
          <span className="text-ink-400">Total</span>
          <strong className="text-brass-300">{formatCents(order.totalCents)}</strong>
        </div>

        {order.notes ? (
          <p className="rounded bg-ink-800 px-3 py-2 text-xs text-ink-300">
            {order.notes}
          </p>
        ) : null}

        <div className="space-y-3">
          <p className="text-sm font-medium text-cream-100">Operação</p>
          <div className="flex flex-wrap gap-2">
            {canAcknowledge ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy === "status-acknowledge"}
                onClick={() => onStatus("acknowledge")}
              >
                <PackageCheck aria-hidden />
                Aguardar confirmação
              </Button>
            ) : null}

            {canPrepare ? (
              <Button
                size="sm"
                disabled={busy === "status-prepare"}
                onClick={() => onStatus("prepare")}
              >
                {busy === "status-prepare" ? (
                  <Loader2 className="animate-spin" aria-hidden />
                ) : (
                  <PackageCheck aria-hidden />
                )}
                Iniciar separação
              </Button>
            ) : null}

            {canReady ? (
              <Button
                size="sm"
                disabled={busy === "status-ready"}
                onClick={() => onStatus("ready")}
              >
                <CheckCircle2 aria-hidden />
                Pronto para retirada
              </Button>
            ) : null}

            {canDeliver ? (
              <Button
                size="sm"
                disabled={busy === "status-deliver"}
                onClick={() => onStatus("deliver")}
              >
                <CheckCircle2 aria-hidden />
                Confirmar entrega
              </Button>
            ) : null}

            {active ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy === "status-cancel"}
                onClick={() => {
                  const reason = window.prompt("Motivo do cancelamento:") ?? "";
                  onStatus("cancel", reason || null);
                }}
              >
                <XCircle aria-hidden />
                Cancelar pedido
              </Button>
            ) : null}
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-sm font-medium text-cream-100">Pagamento</p>
          <div className="flex flex-wrap gap-2">
            {payPending ? (
              <Button size="sm" onClick={onOpenPayment}>
                <CircleDollarSign aria-hidden />
                Confirmar pagamento
              </Button>
            ) : null}

            {order.paymentStatus === "PAID" ? (
              <Button size="sm" variant="secondary" onClick={onOpenPayment}>
                <RotateCcw aria-hidden />
                Estornar pagamento
              </Button>
            ) : null}
          </div>

          {order.paymentStatus === "OVERDUE" ? (
            <Alert variant="error">
              Pagamento atrasado. A entrega pode ocorrer, mas a receita continua
              pendente.
            </Alert>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}

function PaymentModal({
  order,
  busy,
  onClose,
  onConfirm,
  onRefund,
  onOverdue,
}: {
  order: OrderView;
  busy: string | null;
  onClose: () => void;
  onConfirm: (payload: {
    action: "pay";
    method: string;
    receivedCents: number;
  }) => void;
  onRefund: () => void;
  onOverdue: () => void;
}) {
  const [method, setMethod] = useState("CASH");
  const [received, setReceived] = useState((order.totalCents / 100).toFixed(2));
  const [busyLocal, setBusyLocal] = useState(false);
  const isPaid = order.paymentStatus === "PAID";

  // Libera o botão se a ação do servidor falhar (a mensagem aparece na lista).
  useEffect(() => {
    if (busy === null) setBusyLocal(false);
  }, [busy]);

  return (
    <Modal
      open
      onOpenChange={onClose}
      title={isPaid ? "Estornar pagamento" : "Confirmar pagamento"}
      description={`Pedido ${order.numberLabel} · ${formatCents(order.totalCents)}`}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busyLocal}>
            Voltar
          </Button>
          {isPaid ? (
            <Button variant="danger" onClick={onRefund} disabled={busyLocal}>
              <RotateCcw aria-hidden />
              Estornar
            </Button>
          ) : (
            <>
              {order.paymentStatus === "PENDING" ? (
                <Button variant="secondary" onClick={onOverdue} disabled={busyLocal}>
                  Marcar atrasado
                </Button>
              ) : null}
              <Button
                disabled={busyLocal}
                onClick={() => {
                  const cents = Math.round(Number(received.replace(",", ".")) * 100);
                  if (!Number.isFinite(cents) || cents < 0) return;
                  setBusyLocal(true);
                  onConfirm({ action: "pay", method, receivedCents: cents });
                }}
              >
                {busyLocal ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Confirmar
              </Button>
            </>
          )}
        </>
      }
    >
      {isPaid ? (
        <p className="text-sm text-ink-300">
          O estorno cancela a receita no financeiro e reverte os pontos de
          fidelidade do pedido. O motivo é obrigatório.
        </p>
      ) : (
        <div className="space-y-4">
          {order.paymentStatus === "OVERDUE" ? (
            <Alert variant="error">Este pagamento está marcado como atrasado.</Alert>
          ) : null}

          <FormField label="Forma de pagamento" htmlFor="order-method">
            <Select
              id="order-method"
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

          <FormField
            label="Valor recebido (R$)"
            htmlFor="order-received"
            hint="A receita usa o total do pedido."
          >
            <Input
              id="order-received"
              inputMode="decimal"
              value={received}
              onChange={(event) => setReceived(event.target.value)}
            />
          </FormField>

          <p className="text-xs text-ink-500">
            A receita entra no financeiro com vínculo único ao pedido — não pode
            ser contabilizada duas vezes.
          </p>
        </div>
      )}
    </Modal>
  );
}

function Pill({ text, tone }: { text: string; tone: string }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[0.6875rem]",
        tone === "confirmed" &&
          "bg-[var(--color-status-confirmed)]/15 text-[var(--color-status-confirmed)]",
        tone === "canceled" &&
          "bg-[var(--color-status-canceled)]/15 text-[var(--color-status-canceled)]",
        tone === "pending" &&
          "bg-[var(--color-status-pending)]/15 text-[var(--color-status-pending)]",
        tone === "brass" && "bg-brass-500/15 text-brass-300",
        tone === "neutral" && "bg-ink-800 text-ink-300",
      )}
    >
      {text}
    </span>
  );
}

function statusTone(status: string): string {
  if (status === "DELIVERED") return "confirmed";
  if (status === "CANCELED") return "canceled";
  if (status === "READY") return "brass";
  if (status === "PREPARING" || status === "AWAITING_CONFIRMATION") return "pending";
  return "neutral";
}

function paymentTone(status: string): string {
  if (status === "PAID") return "confirmed";
  if (status === "REFUNDED" || status === "OVERDUE") return "canceled";
  return "pending";
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-ink-500">{label}</p>
      <p className="text-cream-100">{value}</p>
    </div>
  );
}
