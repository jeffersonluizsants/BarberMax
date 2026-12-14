"use client";

import { useState } from "react";
import { ChevronDown, Package } from "lucide-react";
import type { OrderView } from "@/server/services/store-service";
import { Card } from "@/components/ui/card";
import { formatCents } from "@/lib/format";
import { cn } from "@/lib/utils";

export const ORDER_STATUS_LABEL: Record<string, string> = {
  RECEIVED: "Pedido recebido",
  AWAITING_CONFIRMATION: "Aguardando confirmação",
  PREPARING: "Em separação",
  READY: "Pronto para retirada",
  DELIVERED: "Entregue",
  CANCELED: "Cancelado",
};

export const ORDER_PAYMENT_LABEL: Record<string, string> = {
  PENDING: "Pagamento pendente",
  PAID: "Pago",
  OVERDUE: "Pagamento atrasado",
  REFUNDED: "Estornado",
};

const FULFILLMENT_LABEL: Record<string, string> = {
  PICKUP: "Retirada na barbearia",
  WITH_APPOINTMENT: "Retirar com o próximo atendimento",
  OTHER: "Outra modalidade",
};

export function CustomerOrders({ initial }: { initial: OrderView[] }) {
  const [orders] = useState(initial);
  const [openId, setOpenId] = useState<string | null>(null);

  if (orders.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-ink-700 px-4 py-10 text-center text-sm text-ink-400">
        Você ainda não fez pedidos na loja.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {orders.map((order) => {
        const open = openId === order.id;

        return (
          <li key={order.id}>
            <Card className="overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenId(open ? null : order.id)}
                className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-ink-800"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink-800">
                    <Package className="size-4 text-brass-400" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm text-cream-100">
                      Pedido {order.numberLabel}
                    </p>
                    <p className="text-xs text-ink-400">
                      {new Date(order.createdAt).toLocaleDateString("pt-BR")} ·{" "}
                      {formatCents(order.totalCents)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill kind="operational" value={order.status} />
                  <StatusPill kind="payment" value={order.paymentStatus} />
                  <ChevronDown
                    className={cn(
                      "size-4 text-ink-400 transition",
                      open && "rotate-180",
                    )}
                    aria-hidden
                  />
                </div>
              </button>

              {open ? (
                <div className="border-t border-ink-800 px-4 py-3">
                  <div className="grid gap-2 text-sm sm:grid-cols-2">
                    <Info label="Status" value={ORDER_STATUS_LABEL[order.status] ?? order.status} />
                    <Info
                      label="Pagamento"
                      value={ORDER_PAYMENT_LABEL[order.paymentStatus] ?? order.paymentStatus}
                    />
                    <Info
                      label="Recebimento"
                      value={FULFILLMENT_LABEL[order.fulfillment] ?? order.fulfillment}
                    />
                    <Info label="Código" value={order.code} />
                  </div>

                  <ul className="mt-3 divide-y divide-ink-800 rounded-md border border-ink-700">
                    {order.items.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                      >
                        <span className="min-w-0 truncate text-cream-100">
                          {item.quantity}× {item.name}
                        </span>
                        <span className="text-ink-300">
                          {formatCents(item.lineTotalCents)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {order.notes ? (
                    <p className="mt-2 rounded bg-ink-800 px-3 py-2 text-xs text-ink-300">
                      {order.notes}
                    </p>
                  ) : null}

                  {order.paymentStatus === "PENDING" ? (
                    <p className="mt-2 text-xs text-ink-500">
                      O pagamento é feito na retirada. A confirmação aparece aqui.
                    </p>
                  ) : null}

                  {order.cancelReason ? (
                    <p className="mt-2 text-xs text-[var(--color-status-canceled)]">
                      Motivo: {order.cancelReason}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </Card>
          </li>
        );
      })}
    </ul>
  );
}

function StatusPill({ kind, value }: { kind: "operational" | "payment"; value: string }) {
  const tone =
    kind === "payment"
      ? value === "PAID"
        ? "confirmed"
        : value === "REFUNDED" || value === "OVERDUE"
          ? "canceled"
          : "pending"
      : value === "DELIVERED"
        ? "confirmed"
        : value === "CANCELED"
          ? "canceled"
          : value === "READY"
            ? "brass"
            : "neutral";

  const label =
    kind === "payment"
      ? (ORDER_PAYMENT_LABEL[value] ?? value)
      : (ORDER_STATUS_LABEL[value] ?? value);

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
      {label}
    </span>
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
