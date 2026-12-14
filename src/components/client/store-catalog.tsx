"use client";

import { useMemo, useState } from "react";
import { Loader2, Minus, Package, Plus, ShoppingBag, Trash2 } from "lucide-react";
import type { StoreProduct } from "@/server/services/store-service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Textarea } from "@/components/ui/select";
import { FormField } from "@/components/ui/field";
import { Alert, Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { formatCents } from "@/lib/format";
import { cn } from "@/lib/utils";

const FULFILLMENT_LABEL = {
  PICKUP: "Retirar na barbearia",
  WITH_APPOINTMENT: "Retirar junto com meu próximo atendimento",
  OTHER: "Outra modalidade (a barbearia confirma)",
} as const;

export function StoreCatalog({ products }: { products: StoreProduct[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [checkout, setCheckout] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const categories = useMemo(
    () => [...new Set(products.map((p) => p.category).filter(Boolean))] as string[],
    [products],
  );

  const visible = products.filter((product) => {
    if (category && product.category !== category) return false;
    if (!query.trim()) return true;
    const term = query.trim().toLowerCase();
    return (
      product.name.toLowerCase().includes(term) ||
      (product.category ?? "").toLowerCase().includes(term)
    );
  });

  const cartRows = products
    .filter((product) => (cart[product.id] ?? 0) > 0)
    .map((product) => ({
      product,
      quantity: cart[product.id] ?? 0,
      lineTotal: (cart[product.id] ?? 0) * product.priceCents,
    }));

  const subtotal = cartRows.reduce((sum, row) => sum + row.lineTotal, 0);

  function add(product: StoreProduct) {
    const limit = product.available ?? 999;
    setCart((current) => {
      const next = Math.min((current[product.id] ?? 0) + 1, Math.max(1, limit));
      return { ...current, [product.id]: next };
    });
  }

  function remove(product: StoreProduct) {
    setCart((current) => {
      const next = (current[product.id] ?? 0) - 1;
      const copy = { ...current };
      if (next <= 0) delete copy[product.id];
      else copy[product.id] = next;
      return copy;
    });
  }

  return (
    <div className="space-y-6">
      {feedback ? <Alert variant="success">{feedback}</Alert> : null}
      {error ? <Alert variant="error">{error}</Alert> : null}

      <div className="flex flex-wrap gap-2">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar produto"
          className="min-w-48 flex-1"
          aria-label="Buscar produto"
        />
        <Select
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          className="w-48"
          aria-label="Filtrar por categoria"
        >
          <option value="">Todas as categorias</option>
          {categories.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </Select>
      </div>

      {visible.length === 0 ? (
        <p className="rounded-md border border-dashed border-ink-700 px-4 py-10 text-center text-sm text-ink-400">
          Nenhum produto disponível na loja.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {visible.map((product) => {
            const soldOut = product.available === 0;
            const inCart = cart[product.id] ?? 0;

            return (
              <Card key={product.id} className="flex flex-col overflow-hidden">
                <div className="flex h-28 items-center justify-center bg-ink-950/60">
                  {product.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Package className="size-8 text-ink-600" aria-hidden />
                  )}
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-cream-100">
                        {product.name}
                      </p>
                      {product.category ? (
                        <p className="text-[0.6875rem] uppercase tracking-wide text-ink-500">
                          {product.category}
                        </p>
                      ) : null}
                    </div>
                    <span className="shrink-0 text-sm font-medium text-brass-300">
                      {formatCents(product.priceCents)}
                    </span>
                  </div>

                  {product.description ? (
                    <p className="mt-2 line-clamp-2 text-xs text-ink-400">
                      {product.description}
                    </p>
                  ) : null}

                  <p className="mt-2 text-xs text-ink-500">
                    {product.available === null
                      ? "Disponível"
                      : product.available > 0
                        ? `${product.available} ${product.unit.toLowerCase()} disponível(is)`
                        : "Esgotado"}
                  </p>

                  <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                    <span className="text-xs text-ink-500">
                      {inCart > 0 ? `${inCart} no carrinho` : ""}
                    </span>

                    {inCart > 0 ? (
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="icon"
                          variant="secondary"
                          onClick={() => remove(product)}
                          aria-label={`Remover um ${product.name}`}
                        >
                          <Minus aria-hidden />
                        </Button>
                        <span className="w-6 text-center font-mono text-sm text-cream-100">
                          {inCart}
                        </span>
                        <Button
                          size="icon"
                          onClick={() => add(product)}
                          disabled={soldOut || inCart >= (product.available ?? 999)}
                          aria-label={`Adicionar um ${product.name}`}
                        >
                          <Plus aria-hidden />
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        disabled={soldOut}
                        onClick={() => add(product)}
                      >
                        <Plus aria-hidden />
                        {soldOut ? "Esgotado" : "Adicionar"}
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {cartRows.length > 0 ? (
        <Card className="sticky bottom-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-cream-100">
                {cartRows.reduce((sum, row) => sum + row.quantity, 0)} item(ns)
              </p>
              <p className="text-xs text-ink-400">
                Subtotal:{" "}
                <strong className="text-brass-300">{formatCents(subtotal)}</strong>
              </p>
            </div>

            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setCart({})}>
                <Trash2 aria-hidden />
                Limpar
              </Button>
              <Button onClick={() => setCheckout(true)}>
                <ShoppingBag aria-hidden />
                Finalizar pedido
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {checkout ? (
        <CheckoutModal
          rows={cartRows}
          subtotal={subtotal}
          onClose={() => setCheckout(false)}
          onSuccess={(message) => {
            setCheckout(false);
            setCart({});
            setFeedback(message);
          }}
        />
      ) : null}
    </div>
  );
}

function CheckoutModal({
  rows,
  subtotal,
  onClose,
  onSuccess,
}: {
  rows: { product: StoreProduct; quantity: number; lineTotal: number }[];
  subtotal: number;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [fulfillment, setFulfillment] = useState<keyof typeof FULFILLMENT_LABEL>("PICKUP");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const response = await fetch("/api/v1/store/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: rows.map((row) => ({
            productId: row.product.id,
            quantity: row.quantity,
          })),
          fulfillment,
          notes: notes.trim() || null,
        }),
      });

      const body = (await response.json()) as {
        message?: string;
        error?: { message: string };
      };

      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível concluir o pedido.");
        return;
      }

      onSuccess(body.message ?? "Pedido recebido.");
    } catch {
      setError("Falha de conexão.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={onClose}
      title="Finalizar pedido"
      description="Retirada na barbearia"
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Voltar
          </Button>
          <Button type="submit" form="checkout-form" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Confirmar pedido
          </Button>
        </>
      }
    >
      <form id="checkout-form" onSubmit={submit} className="space-y-4">
        {error ? <Alert variant="error">{error}</Alert> : null}

        <ul className="divide-y divide-ink-800 rounded-md border border-ink-700">
          {rows.map((row) => (
            <li
              key={row.product.id}
              className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
            >
              <span className="min-w-0 truncate text-cream-100">
                {row.quantity}× {row.product.name}
              </span>
              <span className="text-ink-300">{formatCents(row.lineTotal)}</span>
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-between text-sm">
          <span className="text-ink-400">Total</span>
          <strong className="text-brass-300">{formatCents(subtotal)}</strong>
        </div>

        <FormField label="Como deseja receber" htmlFor="fulfillment">
          <Select
            id="fulfillment"
            value={fulfillment}
            onChange={(event) =>
              setFulfillment(event.target.value as keyof typeof FULFILLMENT_LABEL)
            }
          >
            {Object.entries(FULFILLMENT_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>

        <FormField label="Observações" htmlFor="order-notes">
          <Textarea
            id="order-notes"
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={1000}
            placeholder="Ex.: retirar na sexta à tarde"
          />
        </FormField>

        <p className={cn("text-xs text-ink-500")}>
          O pagamento é confirmado na barbearia. Você acompanha os dois status em
          “Meus pedidos”.
        </p>
      </form>
    </Modal>
  );
}
