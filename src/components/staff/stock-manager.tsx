"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  Loader2,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  TrendingDown,
} from "lucide-react";
import type {
  MovementRow,
  ProductRow,
  ProductUsage,
} from "@/server/services/stock-service";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import { FormField } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select, Switch, Textarea } from "@/components/ui/select";
import { formatCents, parseMoneyToCents, centsToInput } from "@/domain/money";
import { cn } from "@/lib/utils";

type Summary = {
  totalProducts: number;
  lowStockCount: number;
  totalValueCents: number;
  totalUnits: number;
};

type Tab = "products" | "movements" | "reports";

const UNIT_LABEL: Record<string, string> = {
  UN: "un",
  ML: "ml",
  G: "g",
  L: "L",
  KG: "kg",
};

const MOVEMENT_LABEL: Record<string, string> = {
  PURCHASE_IN: "Entrada",
  SERVICE_OUT: "Consumo",
  SALE_OUT: "Venda",
  ADJUSTMENT: "Ajuste",
  LOSS: "Perda",
  RETURN: "Devolução",
};

type ApiError = { error?: { message: string; fieldErrors?: Record<string, string[]> } };

export function StockManager({
  initialProducts,
  initialSummary,
  initialMovements,
  initialReports,
}: {
  initialProducts: ProductRow[];
  initialSummary: Summary;
  initialMovements: MovementRow[];
  initialReports: { mostUsed: ProductUsage[]; mostSold: ProductUsage[]; discrepancies: unknown[] };
}) {
  const [tab, setTab] = useState<Tab>("products");
  const [products, setProducts] = useState(initialProducts);
  const [summary, setSummary] = useState(initialSummary);
  const [movements, setMovements] = useState(initialMovements);
  const [reports, setReports] = useState(initialReports);
  const [query, setQuery] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const [productModal, setProductModal] = useState<ProductRow | "new" | null>(null);
  const [movementModal, setMovementModal] = useState<ProductRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ProductRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (onlyLow) params.set("onlyLowStock", "true");

      const [productsResponse, movementsResponse, reportsResponse] = await Promise.all([
        fetch(`/api/v1/admin/products?${params.toString()}`),
        fetch("/api/v1/admin/stock/movements?limit=60"),
        fetch("/api/v1/admin/stock/reports"),
      ]);

      if (productsResponse.ok) {
        const body = (await productsResponse.json()) as {
          products: ProductRow[];
          summary: Summary;
        };
        setProducts(body.products);
        setSummary(body.summary);
      }
      if (movementsResponse.ok) {
        const body = (await movementsResponse.json()) as { movements: MovementRow[] };
        setMovements(body.movements);
      }
      if (reportsResponse.ok) {
        const body = (await reportsResponse.json()) as {
          mostUsed: ProductUsage[];
          mostSold: ProductUsage[];
          discrepancies: unknown[];
        };
        setReports(body);
      }
    } finally {
      setLoading(false);
    }
  }, [query, onlyLow]);

  // Busca com debounce.
  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh();
    }, 300);
    return () => clearTimeout(timer);
    // `refresh` já depende de query/onlyLow; evita loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, onlyLow]);

  async function handleDelete(product: ProductRow) {
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/admin/products/${product.id}`, {
        method: "DELETE",
      });
      const body = (await response.json()) as { message?: string } & ApiError;

      if (!response.ok) {
        setFeedback({ tone: "error", text: body.error?.message ?? "Não foi possível remover." });
        return;
      }

      setFeedback({ tone: "success", text: body.message ?? "Produto removido." });
      setConfirmDelete(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const lowStock = useMemo(() => products.filter((p) => p.isLowStock), [products]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Operação</p>
          <h1 className="mt-1.5 font-display text-3xl text-cream-50">Estoque</h1>
          <p className="mt-1 text-sm text-ink-400">
            {summary.totalProducts} produto(s) ativo(s) ·{" "}
            {formatCents(summary.totalValueCents)} em estoque
          </p>
        </div>

        <Button onClick={() => setProductModal("new")}>
          <Plus aria-hidden />
          Novo produto
        </Button>
      </div>

      {feedback ? (
        <div className="mt-4">
          <Alert variant={feedback.tone === "success" ? "success" : "error"}>
            {feedback.text}
          </Alert>
        </div>
      ) : null}

      {/* Indicadores */}
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <MetricCard
          label="Produtos ativos"
          value={String(summary.totalProducts)}
          hint={`${summary.totalUnits.toLocaleString("pt-BR")} unidades em estoque`}
          icon={Boxes}
        />
        <MetricCard
          label="Valor estimado"
          value={formatCents(summary.totalValueCents)}
          hint="a preço de custo"
          icon={Package}
        />
        <MetricCard
          label="Abaixo do mínimo"
          value={String(summary.lowStockCount)}
          hint={summary.lowStockCount > 0 ? "requer reposição" : "tudo em ordem"}
          icon={AlertTriangle}
          tone={summary.lowStockCount > 0 ? "warning" : "neutral"}
        />
      </div>

      {/* Abas */}
      <div className="mt-7 flex gap-1 border-b border-ink-800">
        {(
          [
            ["products", "Produtos"],
            ["movements", "Movimentações"],
            ["reports", "Relatórios"],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm transition",
              tab === key
                ? "border-brass-500 text-cream-50"
                : "border-transparent text-ink-400 hover:text-cream-100",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "products" ? (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <div className="relative min-w-56 flex-1">
              <Search
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-500"
                aria-hidden
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar por nome, código ou categoria"
                className="pl-9"
                aria-label="Buscar produtos"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-300">
              <input
                type="checkbox"
                checked={onlyLow}
                onChange={(event) => setOnlyLow(event.target.checked)}
                className="size-4 rounded border-ink-600 bg-ink-900 accent-brass-500"
              />
              Só estoque baixo
              {lowStock.length > 0 ? (
                <span className="rounded-full bg-[var(--color-status-pending)]/15 px-2 py-0.5 text-[0.625rem] text-[var(--color-status-pending)]">
                  {lowStock.length}
                </span>
              ) : null}
            </label>

            {loading ? (
              <Loader2 className="size-4 animate-spin text-ink-500" aria-hidden />
            ) : null}
          </div>

          <div className="mt-4 space-y-2">
            {products.length === 0 ? (
              <div className="rounded-lg border border-dashed border-ink-700 bg-ink-900/50 p-10 text-center">
                <Package className="mx-auto size-8 text-ink-500" aria-hidden />
                <p className="mt-3 text-cream-100">Nenhum produto cadastrado.</p>
                <p className="mt-1 text-sm text-ink-400">
                  Cadastre produtos para controlar consumo e vendas.
                </p>
              </div>
            ) : (
              products.map((product) => (
                <article
                  key={product.id}
                  className={cn(
                    "flex flex-wrap items-start justify-between gap-4 rounded-lg border bg-ink-900 p-4",
                    !product.isActive
                      ? "border-ink-700 opacity-60"
                      : product.isLowStock
                        ? "border-[var(--color-status-pending)]/40"
                        : "border-ink-700",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-medium text-cream-50">{product.name}</h2>
                      <span className="font-mono text-[0.625rem] text-ink-500">
                        {product.sku}
                      </span>
                      {!product.isActive ? <Badge tone="neutral">Inativo</Badge> : null}
                      {product.isLowStock ? (
                        <Badge tone="warning">Estoque baixo</Badge>
                      ) : null}
                      {!product.trackStock ? (
                        <Badge tone="info">Sem controle</Badge>
                      ) : null}
                    </div>

                    <p className="mt-1 text-sm text-ink-300">
                      <span
                        className={cn(
                          "font-medium",
                          product.isLowStock
                            ? "text-[var(--color-status-pending)]"
                            : "text-cream-100",
                        )}
                      >
                        {product.currentStock.toLocaleString("pt-BR")}{" "}
                        {UNIT_LABEL[product.unit]}
                      </span>
                      <span className="text-ink-500">
                        {" "}
                        · mín. {product.minStock.toLocaleString("pt-BR")} ·{" "}
                        {formatCents(product.costCents)} un.
                        {product.salePriceCents
                          ? ` · venda ${formatCents(product.salePriceCents)}`
                          : ""}
                      </span>
                    </p>

                    <p className="mt-0.5 text-xs text-ink-500">
                      {product.category ?? "Sem categoria"}
                      {product.supplier ? ` · ${product.supplier}` : ""}
                      {` · valor ${formatCents(product.stockValueCents)}`}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setMovementModal(product)}
                    >
                      Movimentar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setProductModal(product)}
                      aria-label={`Editar ${product.name}`}
                    >
                      <Pencil aria-hidden />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirmDelete(product)}
                      aria-label={`Excluir ${product.name}`}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </article>
              ))
            )}
          </div>
        </>
      ) : null}

      {tab === "movements" ? (
        <MovementList movements={movements} onRefresh={refresh} />
      ) : null}

      {tab === "reports" ? (
        <ReportsPanel
          mostUsed={reports.mostUsed}
          mostSold={reports.mostSold}
          discrepancies={reports.discrepancies.length}
        />
      ) : null}

      {productModal ? (
        <ProductFormModal
          product={productModal === "new" ? null : productModal}
          onClose={() => setProductModal(null)}
          onSaved={async (message) => {
            setProductModal(null);
            setFeedback({ tone: "success", text: message });
            await refresh();
          }}
        />
      ) : null}

      {movementModal ? (
        <MovementFormModal
          product={movementModal}
          onClose={() => setMovementModal(null)}
          onSaved={async (message) => {
            setMovementModal(null);
            setFeedback({ tone: "success", text: message });
            await refresh();
          }}
        />
      ) : null}

      {confirmDelete ? (
        <Modal
          open
          onOpenChange={() => setConfirmDelete(null)}
          title="Remover produto"
          description={confirmDelete.name}
          size="sm"
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
                Cancelar
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => handleDelete(confirmDelete)}>
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Remover
              </Button>
            </>
          }
        >
          <p className="text-sm text-ink-300">
            Se o produto já teve movimentações, ele será apenas{" "}
            <strong className="text-cream-100">desativado</strong> — o histórico
            contábil é preservado.
          </p>
        </Modal>
      ) : null}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "neutral",
}: {
  label: string;
  value: string;
  hint: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  tone?: "neutral" | "warning";
}) {
  return (
    <div className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-4">
      <div className="flex items-start justify-between">
        <p className="text-xs uppercase tracking-[0.14em] text-ink-400">{label}</p>
        <Icon
          className={cn(
            "size-4",
            tone === "warning" ? "text-[var(--color-status-pending)]" : "text-ink-500",
          )}
          aria-hidden
        />
      </div>
      <p className="mt-2 font-display text-2xl text-cream-50">{value}</p>
      <p className="mt-0.5 text-xs text-ink-500">{hint}</p>
    </div>
  );
}

function MovementList({
  movements,
  onRefresh,
}: {
  movements: MovementRow[];
  onRefresh: () => Promise<void>;
}) {
  return (
    <div className="mt-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-ink-400">
          Últimas {movements.length} movimentação(ões)
        </p>
        <Button size="sm" variant="secondary" onClick={() => void onRefresh()}>
          Atualizar
        </Button>
      </div>

      {movements.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-ink-700 bg-ink-900/50 p-8 text-center text-sm text-ink-400">
          Nenhuma movimentação registrada.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-ink-800 overflow-hidden rounded-lg border border-ink-700 bg-ink-900">
          {movements.map((movement) => {
            const positive = movement.quantityDelta > 0;
            return (
              <li key={movement.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-full",
                      positive
                        ? "bg-[var(--color-status-confirmed)]/15 text-[var(--color-status-confirmed)]"
                        : "bg-[var(--color-status-canceled)]/15 text-[var(--color-status-canceled)]",
                    )}
                  >
                    {positive ? (
                      <ArrowUpRight className="size-4" aria-hidden />
                    ) : (
                      <ArrowDownRight className="size-4" aria-hidden />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm text-cream-100">
                      {movement.productName}
                      <span className="ml-2 text-xs text-ink-500">
                        {MOVEMENT_LABEL[movement.type] ?? movement.type}
                      </span>
                    </p>
                    <p className="truncate text-xs text-ink-400">
                      {movement.reason ?? "—"}
                      {movement.actorName ? ` · ${movement.actorName}` : ""}
                      {movement.appointmentCode ? ` · ${movement.appointmentCode}` : ""}
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <p
                    className={cn(
                      "font-mono text-sm",
                      positive
                        ? "text-[var(--color-status-confirmed)]"
                        : "text-[var(--color-status-canceled)]",
                    )}
                  >
                    {positive ? "+" : ""}
                    {movement.quantityDelta.toLocaleString("pt-BR")}{" "}
                    {UNIT_LABEL[movement.unit]}
                  </p>
                  <p className="text-[0.625rem] text-ink-500">
                    {new Date(movement.createdAt).toLocaleString("pt-BR", {
                      timeZone: "America/Bahia",
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function ReportsPanel({
  mostUsed,
  mostSold,
  discrepancies,
}: {
  mostUsed: ProductUsage[];
  mostSold: ProductUsage[];
  discrepancies: number;
}) {
  return (
    <div className="mt-5 space-y-6">
      <section className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-5">
        <div className="flex items-center gap-2">
          <TrendingDown className="size-4 text-brass-400" aria-hidden />
          <h2 className="font-display text-lg text-cream-50">Produtos mais usados</h2>
        </div>
        <p className="mt-0.5 text-xs text-ink-500">
          Consumo em atendimentos nos últimos 30 dias.
        </p>

        {mostUsed.length === 0 ? (
          <p className="mt-3 text-sm text-ink-400">Sem consumo registrado no período.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {mostUsed.map((item, index) => (
              <li key={item.productId} className="flex items-center justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="w-4 shrink-0 text-xs text-ink-500">{index + 1}.</span>
                  <span className="truncate text-cream-100">{item.productName}</span>
                </span>
                <span className="shrink-0 text-ink-300">
                  {item.totalQuantity.toLocaleString("pt-BR")}{" "}
                  {UNIT_LABEL[item.unit]} · {formatCents(item.totalCostCents)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-5">
        <h2 className="font-display text-lg text-cream-50">Produtos mais vendidos</h2>
        <p className="mt-0.5 text-xs text-ink-500">
          Vendas registradas nos últimos 30 dias.
        </p>

        {mostSold.length === 0 ? (
          <p className="mt-3 text-sm text-ink-400">Sem vendas registradas no período.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {mostSold.map((item, index) => (
              <li key={item.productId} className="flex items-center justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="w-4 shrink-0 text-xs text-ink-500">{index + 1}.</span>
                  <span className="truncate text-cream-100">{item.productName}</span>
                </span>
                <span className="shrink-0 text-ink-300">
                  {item.totalQuantity.toLocaleString("pt-BR")}{" "}
                  {UNIT_LABEL[item.unit]} · {formatCents(item.totalCostCents)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-5">
        <h2 className="font-display text-lg text-cream-50">Conciliação do estoque</h2>
        <p className="mt-0.5 text-xs text-ink-500">
          Compara o saldo em cache com a soma das movimentações.
        </p>

        {discrepancies === 0 ? (
          <Alert variant="success" className="mt-3">
            Nenhuma divergência encontrada. O saldo confere com o histórico.
          </Alert>
        ) : (
          <Alert variant="error" className="mt-3">
            {discrepancies} produto(s) com divergência entre saldo e histórico.
            Verifique antes de confiar nos números.
          </Alert>
        )}
      </section>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Modais
// ─────────────────────────────────────────────────────────────────────────────

function ProductFormModal({
  product,
  onClose,
  onSaved,
}: {
  product: ProductRow | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const isEdit = Boolean(product);

  const [sku, setSku] = useState(product?.sku ?? "");
  const [name, setName] = useState(product?.name ?? "");
  const [category, setCategory] = useState(product?.category ?? "");
  const [description, setDescription] = useState("");
  const [unit, setUnit] = useState<string>(product?.unit ?? "UN");
  const [initialQuantity, setInitialQuantity] = useState("0");
  const [minStock, setMinStock] = useState(String(product?.minStock ?? 0));
  const [cost, setCost] = useState(product ? centsToInput(product.costCents) : "");
  const [salePrice, setSalePrice] = useState(
    product?.salePriceCents ? centsToInput(product.salePriceCents) : "",
  );
  const [supplier, setSupplier] = useState(product?.supplier ?? "");
  const [trackStock, setTrackStock] = useState(product?.trackStock ?? true);
  const [isActive, setIsActive] = useState(product?.isActive ?? true);
  const [isVisibleInStore, setIsVisibleInStore] = useState(
    product?.isVisibleInStore ?? false,
  );
  const [subscriptionDiscountEligible, setSubscriptionDiscountEligible] =
    useState(product?.subscriptionDiscountEligible ?? false);
  const [storeDescription, setStoreDescription] = useState(
    product?.storeDescription ?? "",
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const costCents = parseMoneyToCents(cost || "0");
    if (costCents === null) {
      setFieldErrors({ costCents: ["Valor de custo inválido."] });
      return;
    }

    const salePriceCents = salePrice ? parseMoneyToCents(salePrice) : null;
    if (salePrice && salePriceCents === null) {
      setFieldErrors({ salePriceCents: ["Preço de venda inválido."] });
      return;
    }

    const payload = {
      sku,
      name,
      category: category.trim() || null,
      description: description.trim() || null,
      unit,
      minStock: Number(minStock) || 0,
      costCents,
      salePriceCents,
      supplier: supplier.trim() || null,
      trackStock,
      isActive,
      isVisibleInStore,
      storeDescription: storeDescription.trim() || null,
      subscriptionDiscountEligible,
      ...(!isEdit ? { initialQuantity: Number(initialQuantity) || 0 } : {}),
    };

    setBusy(true);
    try {
      const response = await fetch(
        isEdit ? `/api/v1/admin/products/${product!.id}` : "/api/v1/admin/products",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      const body = (await response.json()) as ApiError;
      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível salvar.");
        if (body.error?.fieldErrors) setFieldErrors(body.error.fieldErrors);
        return;
      }

      await onSaved(isEdit ? "Produto atualizado." : "Produto cadastrado.");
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
      title={isEdit ? "Editar produto" : "Novo produto"}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" form="product-form" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Salvar
          </Button>
        </>
      }
    >
      <form id="product-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? <Alert variant="error">{error}</Alert> : null}

        <div className="grid gap-4 sm:grid-cols-3">
          <FormField label="Código (SKU)" htmlFor="sku" error={fieldErrors.sku?.[0]}>
            <Input
              id="sku"
              value={sku}
              onChange={(event) => setSku(event.target.value.toUpperCase())}
              placeholder="SH-001"
              required
            />
          </FormField>

          <FormField
            label="Nome"
            htmlFor="pname"
            className="sm:col-span-2"
            error={fieldErrors.name?.[0]}
          >
            <Input
              id="pname"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Shampoo profissional"
              required
            />
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Categoria" htmlFor="pcategory">
            <Input
              id="pcategory"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              placeholder="Cabelo, barba, limpeza…"
            />
          </FormField>

          <FormField label="Unidade" htmlFor="punit">
            <Select id="punit" value={unit} onChange={(event) => setUnit(event.target.value)}>
              <option value="UN">Unidade (un)</option>
              <option value="ML">Mililitro (ml)</option>
              <option value="L">Litro (L)</option>
              <option value="G">Grama (g)</option>
              <option value="KG">Quilograma (kg)</option>
            </Select>
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          {!isEdit ? (
            <FormField
              label="Estoque inicial"
              htmlFor="pinitial"
              hint="Gera movimentação de entrada."
              error={fieldErrors.initialQuantity?.[0]}
            >
              <Input
                id="pinitial"
                type="number"
                min={0}
                step="0.001"
                value={initialQuantity}
                onChange={(event) => setInitialQuantity(event.target.value)}
              />
            </FormField>
          ) : null}

          <FormField label="Estoque mínimo" htmlFor="pmin" error={fieldErrors.minStock?.[0]}>
            <Input
              id="pmin"
              type="number"
              min={0}
              step="0.001"
              value={minStock}
              onChange={(event) => setMinStock(event.target.value)}
            />
          </FormField>

          <FormField label="Custo unitário" htmlFor="pcost" error={fieldErrors.costCents?.[0]}>
            <Input
              id="pcost"
              inputMode="decimal"
              value={cost}
              onChange={(event) => setCost(event.target.value)}
              placeholder="0,00"
            />
          </FormField>

          <FormField label="Preço de venda" htmlFor="psale" error={fieldErrors.salePriceCents?.[0]}>
            <Input
              id="psale"
              inputMode="decimal"
              value={salePrice}
              onChange={(event) => setSalePrice(event.target.value)}
              placeholder="opcional"
            />
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Fornecedor" htmlFor="psupplier">
            <Input
              id="psupplier"
              value={supplier}
              onChange={(event) => setSupplier(event.target.value)}
            />
          </FormField>
        </div>

        <FormField label="Descrição" htmlFor="pdesc">
          <Textarea
            id="pdesc"
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={2000}
          />
        </FormField>

        <FormField
          label="Descrição para a loja"
          htmlFor="pstore-desc"
          hint="Se preenchida, substitui a descrição interna na vitrine."
        >
          <Textarea
            id="pstore-desc"
            rows={2}
            value={storeDescription}
            onChange={(event) => setStoreDescription(event.target.value)}
            maxLength={2000}
          />
        </FormField>

        <div className="space-y-3 rounded-lg border border-ink-700 bg-ink-950/40 p-4">
          <Switch
            id="trackStock"
            checked={trackStock}
            onChange={setTrackStock}
            label="Controlar estoque"
            description="Desligue para itens que não precisam de saldo (ex.: materiais por empreitada)."
          />
          <Switch
            id="isVisibleInStore"
            checked={isVisibleInStore}
            onChange={setIsVisibleInStore}
            label="Exibir na loja do cliente"
            description="Requer preço de venda definido."
          />
          <Switch
            id="subscriptionDiscountEligible"
            checked={subscriptionDiscountEligible}
            onChange={setSubscriptionDiscountEligible}
            label="Aceita desconto de assinatura"
            description="Aplica o percentual do plano no checkout."
          />
          <Switch
            id="isActive"
            checked={isActive}
            onChange={setIsActive}
            label="Produto ativo"
            description="Inativo não aparece nas listas de seleção."
          />
        </div>
      </form>
    </Modal>
  );
}

function MovementFormModal({
  product,
  onClose,
  onSaved,
}: {
  product: ProductRow;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const [type, setType] = useState<string>("PURCHASE_IN");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [unitCost, setUnitCost] = useState(centsToInput(product.costCents));

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const isAdjustment = type === "ADJUSTMENT";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const parsedQuantity = Number(quantity);
    if (Number.isNaN(parsedQuantity)) {
      setFieldErrors({ quantity: ["Informe uma quantidade válida."] });
      return;
    }

    const unitCostCents = parseMoneyToCents(unitCost || "0");

    const payload = {
      productId: product.id,
      type,
      quantity: parsedQuantity,
      unitCostCents,
      reason: reason.trim() || null,
    };

    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/stock/movements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = (await response.json()) as { newStock?: number } & ApiError;
      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível registrar.");
        if (body.error?.fieldErrors) setFieldErrors(body.error.fieldErrors);
        return;
      }

      await onSaved(
        `Movimentação registrada. Novo saldo: ${Number(body.newStock).toLocaleString("pt-BR")} ${UNIT_LABEL[product.unit]}.`,
      );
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
      title="Movimentar estoque"
      description={`${product.name} · saldo atual ${product.currentStock.toLocaleString("pt-BR")} ${UNIT_LABEL[product.unit]}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" form="movement-form" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Registrar
          </Button>
        </>
      }
    >
      <form id="movement-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? <Alert variant="error">{error}</Alert> : null}

        <FormField label="Tipo de movimentação" htmlFor="mtype">
          <Select id="mtype" value={type} onChange={(event) => setType(event.target.value)}>
            <option value="PURCHASE_IN">Entrada (compra)</option>
            <option value="SALE_OUT">Venda ao cliente</option>
            <option value="LOSS">Perda ou avaria</option>
            <option value="RETURN">Devolução</option>
            <option value="ADJUSTMENT">Ajuste de inventário</option>
          </Select>
        </FormField>

        <FormField
          label={isAdjustment ? "Quantidade contada" : "Quantidade"}
          htmlFor="mquantity"
          hint={
            isAdjustment
              ? "Informe o total físico contado. O sistema calcula a diferença."
              : undefined
          }
          error={fieldErrors.quantity?.[0]}
        >
          <Input
            id="mquantity"
            type="number"
            min={isAdjustment ? 0 : 0.001}
            step="0.001"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            placeholder={isAdjustment ? String(product.currentStock) : "0"}
            required
          />
        </FormField>

        <FormField label="Custo unitário" htmlFor="mcost" error={fieldErrors.unitCostCents?.[0]}>
          <Input
            id="mcost"
            inputMode="decimal"
            value={unitCost}
            onChange={(event) => setUnitCost(event.target.value)}
          />
        </FormField>

        <FormField
          label="Motivo / observação"
          htmlFor="mreason"
          hint={isAdjustment ? "Obrigatório para ajuste." : "Opcional, mas ajuda na auditoria."}
          error={fieldErrors.reason?.[0]}
        >
          <Input
            id="mreason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Compra do fornecedor, contagem mensal…"
          />
        </FormField>
      </form>
    </Modal>
  );
}
