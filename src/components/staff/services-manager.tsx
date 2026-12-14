"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import type { ServiceRow } from "@/server/services/service-management";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Switch, Textarea } from "@/components/ui/select";
import { FormField } from "@/components/ui/field";
import { Alert } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCents, parseMoneyToCents, centsToInput } from "@/domain/money";
import { formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";

type Meta = {
  categories: { id: string; name: string }[];
  professionals: { id: string; displayName: string }[];
  products: { id: string; name: string; unit: string; currentStock: number }[];
};

type ConsumptionRow = { productId: string; quantity: string };

type ApiError = {
  error?: { message: string; fieldErrors?: Record<string, string[]> };
};

export function ServicesManager({
  initialServices,
  meta,
}: {
  initialServices: ServiceRow[];
  meta: Meta;
}) {
  const [services, setServices] = useState(initialServices);
  const [editing, setEditing] = useState<ServiceRow | "new" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ServiceRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function refresh() {
    const response = await fetch("/api/v1/admin/services");
    if (!response.ok) return;
    const body = (await response.json()) as { services: ServiceRow[] };
    setServices(body.services);
  }

  async function handleDelete(service: ServiceRow) {
    setBusy(true);
    setFeedback(null);
    try {
      const response = await fetch(`/api/v1/admin/services/${service.id}`, {
        method: "DELETE",
      });
      const body = (await response.json()) as { message?: string } & ApiError;

      if (!response.ok) {
        setFeedback({ tone: "error", text: body.error?.message ?? "Não foi possível remover." });
        return;
      }

      setFeedback({ tone: "success", text: body.message ?? "Serviço removido." });
      setConfirmDelete(null);
      await refresh();
    } catch {
      setFeedback({ tone: "error", text: "Falha de conexão." });
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(service: ServiceRow) {
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/admin/services/${service.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !service.isActive }),
      });
      if (response.ok) await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Catálogo</p>
          <h1 className="mt-1.5 font-display text-3xl text-cream-50">Serviços</h1>
          <p className="mt-1 text-sm text-ink-400">
            {services.filter((s) => s.isActive && !s.deletedAt).length} ativo(s) ·{" "}
            {services.length} no total
          </p>
        </div>

        <Button onClick={() => setEditing("new")}>
          <Plus aria-hidden />
          Novo serviço
        </Button>
      </div>

      {feedback ? (
        <div className="mt-4">
          <Alert variant={feedback.tone === "success" ? "success" : "error"}>
            {feedback.text}
          </Alert>
        </div>
      ) : null}

      <div className="mt-6 space-y-2">
        {services.length === 0 ? (
          <div className="rounded-lg border border-dashed border-ink-700 bg-ink-900/50 p-10 text-center">
            <p className="text-cream-100">Nenhum serviço cadastrado.</p>
            <p className="mt-1 text-sm text-ink-400">
              Cadastre o primeiro para começar a receber agendamentos.
            </p>
          </div>
        ) : (
          services.map((service) => {
            const inactive = !service.isActive || service.deletedAt;
            return (
              <article
                key={service.id}
                className={cn(
                  "flex flex-wrap items-start justify-between gap-4 rounded-lg border border-ink-700 bg-ink-900 p-4",
                  inactive && "opacity-60",
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-medium text-cream-50">{service.name}</h2>
                    {service.deletedAt ? (
                      <Badge tone="danger">Removido</Badge>
                    ) : service.isActive ? (
                      <Badge tone="success">Ativo</Badge>
                    ) : (
                      <Badge tone="neutral">Inativo</Badge>
                    )}
                    {service.autoConsumeStock ? (
                      <span className="rounded-full border border-brass-500/40 px-2 py-0.5 text-[0.625rem] uppercase tracking-wide text-brass-300">
                        Baixa de estoque
                      </span>
                    ) : null}
                  </div>

                  <p className="mt-1 text-sm text-ink-300">
                    {formatCents(service.priceCents)} · {formatDuration(service.durationMin)}
                    {service.categoryName ? ` · ${service.categoryName}` : ""}
                  </p>

                  <p className="mt-1 text-xs text-ink-500">
                    {service.professionals.length > 0
                      ? service.professionals.map((p) => p.displayName).join(", ")
                      : "Nenhum profissional habilitado"}
                    {service.consumption.length > 0
                      ? ` · consome ${service.consumption.length} produto(s)`
                      : ""}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {service.futureAppointments > 0 ? (
                    <span className="text-xs text-ink-500">
                      {service.futureAppointments} futuro(s)
                    </span>
                  ) : null}

                  <Button size="sm" variant="secondary" onClick={() => setEditing(service)}>
                    Editar
                  </Button>

                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => toggleActive(service)}
                  >
                    {service.isActive ? "Desativar" : "Ativar"}
                  </Button>

                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setConfirmDelete(service)}
                    aria-label={`Excluir ${service.name}`}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              </article>
            );
          })
        )}
      </div>

      {editing ? (
        <ServiceFormModal
          service={editing === "new" ? null : editing}
          meta={meta}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            setFeedback({ tone: "success", text: "Serviço salvo." });
            await refresh();
          }}
        />
      ) : null}

      {confirmDelete ? (
        <Modal
          open
          onOpenChange={() => setConfirmDelete(null)}
          title="Excluir serviço"
          description={confirmDelete.name}
          size="sm"
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => handleDelete(confirmDelete)}
              >
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Excluir
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-ink-300">
            <p>
              Se o serviço já foi usado ou tem agendamentos futuros, ele será
              apenas <strong className="text-cream-100">desativado</strong> — o
              histórico e a agenda permanecem intactos.
            </p>
            {confirmDelete.futureAppointments > 0 ? (
              <Alert variant="error">
                Existem {confirmDelete.futureAppointments} agendamento(s) futuro(s).
                Cancele ou reagende antes de excluir.
              </Alert>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function ServiceFormModal({
  service,
  meta,
  onClose,
  onSaved,
}: {
  service: ServiceRow | null;
  meta: Meta;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const isEdit = Boolean(service);

  const [name, setName] = useState(service?.name ?? "");
  const [description, setDescription] = useState(service?.description ?? "");
  const [categoryId, setCategoryId] = useState(service?.categoryId ?? "");
  const [price, setPrice] = useState(service ? centsToInput(service.priceCents) : "");
  const [duration, setDuration] = useState(String(service?.durationMin ?? 30));
  const [bufferBefore, setBufferBefore] = useState(String(service?.bufferBeforeMin ?? 0));
  const [bufferAfter, setBufferAfter] = useState(String(service?.bufferAfterMin ?? 0));
  const [isActive, setIsActive] = useState(service?.isActive ?? true);
  const [autoConsume, setAutoConsume] = useState(service?.autoConsumeStock ?? false);
  const [loyaltyPoints, setLoyaltyPoints] = useState(
    service?.loyaltyPointsOverride != null ? String(service.loyaltyPointsOverride) : "",
  );
  const [professionalIds, setProfessionalIds] = useState<string[]>(
    service?.professionals.map((p) => p.id) ?? meta.professionals.map((p) => p.id),
  );
  const [consumption, setConsumption] = useState<ConsumptionRow[]>(
    service?.consumption.map((c) => ({
      productId: c.productId,
      quantity: String(c.quantity),
    })) ?? [],
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  // Produtos únicos disponíveis para adicionar.
  const availableProducts = meta.products.filter(
    (product) => !consumption.some((c) => c.productId === product.id),
  );

  function toggleProfessional(id: string) {
    setProfessionalIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const priceCents = parseMoneyToCents(price);
    if (priceCents === null) {
      setFieldErrors({ priceCents: ["Informe um valor válido."] });
      return;
    }

    const payload = {
      name: name.trim(),
      description: description.trim() || null,
      categoryId: categoryId || null,
      priceCents,
      durationMin: Number(duration),
      bufferBeforeMin: Number(bufferBefore) || 0,
      bufferAfterMin: Number(bufferAfter) || 0,
      isActive,
      autoConsumeStock: autoConsume,
      loyaltyPointsOverride: loyaltyPoints.trim() ? Number(loyaltyPoints) : null,
      professionalIds,
      consumption: autoConsume
        ? consumption
            .filter((c) => c.productId && Number(c.quantity) > 0)
            .map((c) => ({ productId: c.productId, quantity: Number(c.quantity) }))
        : [],
    };

    setBusy(true);
    try {
      const response = await fetch(
        isEdit ? `/api/v1/admin/services/${service!.id}` : "/api/v1/admin/services",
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

      await onSaved();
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
      title={isEdit ? "Editar serviço" : "Novo serviço"}
      description={
        isEdit
          ? "Novos preços valem para agendamentos criados a partir de agora."
          : "Defina preço, duração e quem executa."
      }
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" form="service-form" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Salvar
          </Button>
        </>
      }
    >
      <form id="service-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? <Alert variant="error">{error}</Alert> : null}

        <FormField label="Nome" htmlFor="name" error={fieldErrors.name?.[0]}>
          <Input
            id="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Corte degradê"
            required
          />
        </FormField>

        <FormField label="Descrição" htmlFor="description" error={fieldErrors.description?.[0]}>
          <Textarea
            id="description"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Detalhes que ajudam o cliente a escolher"
            maxLength={2000}
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Categoria" htmlFor="category">
            <Select
              id="category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Sem categoria</option>
              {meta.categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label="Preço" htmlFor="price" error={fieldErrors.priceCents?.[0]}>
            <Input
              id="price"
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="45,00"
              required
            />
          </FormField>
        </div>

        <FormField
          label="Pontos de fidelidade"
          htmlFor="loyalty-points"
          error={fieldErrors.loyaltyPointsOverride?.[0]}
          hint="Opcional. Vazio usa a pontuação geral do programa. Use 0 para não pontuar."
        >
          <Input
            id="loyalty-points"
            type="number"
            min={0}
            value={loyaltyPoints}
            onChange={(e) => setLoyaltyPoints(e.target.value)}
            placeholder="10"
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-3">
          <FormField
            label="Duração (min)"
            htmlFor="duration"
            error={fieldErrors.durationMin?.[0]}
          >
            <Input
              id="duration"
              type="number"
              min={5}
              max={480}
              step={5}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              required
            />
          </FormField>

          <FormField label="Preparação (min)" htmlFor="bufferBefore">
            <Input
              id="bufferBefore"
              type="number"
              min={0}
              max={120}
              step={5}
              value={bufferBefore}
              onChange={(e) => setBufferBefore(e.target.value)}
            />
          </FormField>

          <FormField label="Limpeza (min)" htmlFor="bufferAfter">
            <Input
              id="bufferAfter"
              type="number"
              min={0}
              max={120}
              step={5}
              value={bufferAfter}
              onChange={(e) => setBufferAfter(e.target.value)}
            />
          </FormField>
        </div>

        <div className="space-y-3 rounded-lg border border-ink-700 bg-ink-950/40 p-4">
          <Switch
            id="isActive"
            checked={isActive}
            onChange={setIsActive}
            label="Serviço ativo"
            description="Inativo não aparece no catálogo, mas o histórico é preservado."
          />

          <Switch
            id="autoConsume"
            checked={autoConsume}
            onChange={setAutoConsume}
            label="Baixar produtos do estoque ao concluir"
            description="Desconta automaticamente os produtos configurados abaixo."
          />
        </div>

        {autoConsume ? (
          <div className="rounded-lg border border-ink-700 p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-medium text-cream-100">
                Produtos consumidos por atendimento
              </h3>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={availableProducts.length === 0}
                onClick={() => {
                  const next = availableProducts[0];
                  if (next) {
                    setConsumption((current) => [
                      ...current,
                      { productId: next.id, quantity: "1" },
                    ]);
                  }
                }}
              >
                <Plus aria-hidden />
                Adicionar
              </Button>
            </div>

            {meta.products.length === 0 ? (
              <p className="mt-2 text-xs text-ink-400">
                Nenhum produto cadastrado. Cadastre produtos no módulo de estoque
                para vincular ao serviço.
              </p>
            ) : consumption.length === 0 ? (
              <p className="mt-2 text-xs text-ink-400">
                Nenhum produto vinculado. O serviço não dará baixa no estoque.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {consumption.map((item, index) => {
                  const product = meta.products.find((p) => p.id === item.productId);
                  return (
                    <li key={item.productId} className="flex items-center gap-2">
                      <Select
                        value={item.productId}
                        onChange={(event) => {
                          const value = event.target.value;
                          setConsumption((current) =>
                            current.map((row, i) =>
                              i === index ? { ...row, productId: value } : row,
                            ),
                          );
                        }}
                        className="flex-1"
                      >
                        {meta.products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </Select>

                      <Input
                        type="number"
                        min={0.001}
                        step="0.001"
                        value={item.quantity}
                        onChange={(event) => {
                          const value = event.target.value;
                          setConsumption((current) =>
                            current.map((row, i) =>
                              i === index ? { ...row, quantity: value } : row,
                            ),
                          );
                        }}
                        className="w-24"
                        aria-label="Quantidade"
                      />

                      <span className="w-8 text-xs text-ink-500">
                        {product?.unit ?? ""}
                      </span>

                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Remover produto"
                        onClick={() =>
                          setConsumption((current) =>
                            current.filter((_, i) => i !== index),
                          )
                        }
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : null}

        <div className="rounded-lg border border-ink-700 p-4">
          <h3 className="text-sm font-medium text-cream-100">
            Profissionais habilitados
          </h3>
          <p className="mt-0.5 text-xs text-ink-400">
            Sem profissionais marcados, o serviço não é ofertado.
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            {meta.professionals.map((professional) => {
              const active = professionalIds.includes(professional.id);
              return (
                <button
                  key={professional.id}
                  type="button"
                  onClick={() => toggleProfessional(professional.id)}
                  aria-pressed={active}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-xs transition",
                    active
                      ? "border-brass-500 bg-brass-500/15 text-brass-300"
                      : "border-ink-600 text-ink-300 hover:border-ink-500",
                  )}
                >
                  {professional.displayName}
                </button>
              );
            })}
          </div>
          {fieldErrors.professionalIds?.[0] ? (
            <p className="mt-2 text-xs text-[var(--color-status-canceled)]">
              {fieldErrors.professionalIds[0]}
            </p>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
