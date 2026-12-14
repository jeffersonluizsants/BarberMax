"use client";

import { useState } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import type { SubscriptionPlanRow } from "@/server/services/subscription-service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Switch, Textarea } from "@/components/ui/select";
import { FormField } from "@/components/ui/field";
import { Alert, Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { formatCents } from "@/lib/format";

type ApiError = { error?: { message: string; fieldErrors?: Record<string, string[]> } };

export function PlansManager({
  initial,
  services,
}: {
  initial: SubscriptionPlanRow[];
  services: { id: string; name: string }[];
}) {
  const [plans, setPlans] = useState(initial);
  const [editing, setEditing] = useState<SubscriptionPlanRow | "new" | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function reload() {
    const response = await fetch("/api/v1/admin/subscription-plans?all=1");
    if (!response.ok) return;
    const body = (await response.json()) as { plans: SubscriptionPlanRow[] };
    setPlans(body.plans);
  }

  async function remove(plan: SubscriptionPlanRow) {
    if (!window.confirm(`Desativar o plano "${plan.name}"? Assinaturas atuais são preservadas.`)) {
      return;
    }

    setBusy(plan.id);
    setFeedback(null);
    setError(null);
    try {
      const response = await fetch(`/api/v1/admin/subscription-plans/${plan.id}`, {
        method: "DELETE",
      });
      const body = (await response.json()) as { message?: string } & ApiError;
      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível desativar.");
        return;
      }
      setFeedback(body.message ?? "Plano desativado.");
      await reload();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Assinaturas</p>
          <h1 className="mt-1.5 font-display text-3xl text-cream-50">Planos</h1>
          <p className="mt-1 text-sm text-ink-400">
            {plans.filter((plan) => plan.isActive).length} ativo(s) de {plans.length}
          </p>
        </div>

        <Button onClick={() => setEditing("new")}>
          <Plus aria-hidden />
          Novo plano
        </Button>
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

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {plans.map((plan) => (
          <Card key={plan.id} className="flex flex-col p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-display text-lg text-cream-50">{plan.name}</p>
                <p className="font-mono text-sm text-brass-300">
                  {formatCents(plan.priceCents)}/mês
                </p>
              </div>
              {!plan.isActive ? (
                <span className="rounded-full bg-ink-800 px-2 py-0.5 text-[0.6875rem] text-ink-400">
                  Inativo
                </span>
              ) : null}
            </div>

            <p className="mt-2 text-xs text-ink-400">
              {plan.includedServices} serviços/mês · {plan.durationDays} dias ·{" "}
              {plan.activeSubscribers} assinante(s)
            </p>

            <ul className="mt-2 flex-1 space-y-1 text-xs text-ink-300">
              <li>{plan.priorityBooking ? "Agendamento prioritário" : "Sem prioridade"}</li>
              {plan.productDiscountPercentBps > 0 ? (
                <li>{plan.productDiscountPercentBps / 100}% em produtos</li>
              ) : null}
              {plan.serviceNames.length > 0 ? (
                <li>Serviços: {plan.serviceNames.join(", ")}</li>
              ) : (
                <li>Todos os serviços</li>
              )}
              {plan.benefits.map((benefit) => (
                <li key={benefit}>{benefit}</li>
              ))}
            </ul>

            <div className="mt-3 flex justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => setEditing(plan)}>
                <Pencil aria-hidden />
                Editar
              </Button>
              {plan.isActive ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy === plan.id}
                  onClick={() => void remove(plan)}
                >
                  {busy === plan.id ? (
                    <Loader2 className="animate-spin" aria-hidden />
                  ) : (
                    <Trash2 aria-hidden />
                  )}
                  Desativar
                </Button>
              ) : null}
            </div>
          </Card>
        ))}

        {plans.length === 0 ? (
          <p className="text-sm text-ink-400">Nenhum plano cadastrado.</p>
        ) : null}
      </div>

      {editing ? (
        <PlanFormModal
          plan={editing === "new" ? null : editing}
          services={services}
          onClose={() => setEditing(null)}
          onSaved={async (message) => {
            setEditing(null);
            setFeedback(message);
            await reload();
          }}
        />
      ) : null}
    </div>
  );
}

function PlanFormModal({
  plan,
  services,
  onClose,
  onSaved,
}: {
  plan: SubscriptionPlanRow | null;
  services: { id: string; name: string }[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const isEdit = Boolean(plan);
  const [name, setName] = useState(plan?.name ?? "");
  const [description, setDescription] = useState(plan?.description ?? "");
  const [price, setPrice] = useState(
    plan ? (plan.priceCents / 100).toFixed(2) : "79.90",
  );
  const [included, setIncluded] = useState(String(plan?.includedServices ?? 4));
  const [duration, setDuration] = useState(String(plan?.durationDays ?? 30));
  const [discount, setDiscount] = useState(
    plan ? String(plan.productDiscountPercentBps / 100) : "0",
  );
  const [priority, setPriority] = useState(plan?.priorityBooking ?? true);
  const [benefits, setBenefits] = useState((plan?.benefits ?? []).join("\n"));
  const [serviceIds, setServiceIds] = useState<string[]>(plan?.serviceIds ?? []);
  const [isActive, setIsActive] = useState(plan?.isActive ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  function toggleService(serviceId: string) {
    setServiceIds((current) =>
      current.includes(serviceId)
        ? current.filter((id) => id !== serviceId)
        : [...current, serviceId],
    );
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});

    const priceCents = Math.round(Number(price.replace(",", ".")) * 100);

    try {
      const response = await fetch(
        isEdit
          ? `/api/v1/admin/subscription-plans/${plan!.id}`
          : "/api/v1/admin/subscription-plans",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim() || null,
            priceCents,
            includedServices: Number(included),
            durationDays: Number(duration),
            productDiscountPercentBps: Math.round(Number(discount) * 100),
            priorityBooking: priority,
            benefits: benefits
              .split("\n")
              .map((value) => value.trim())
              .filter(Boolean)
              .slice(0, 20),
            serviceIds,
            isActive,
          }),
        },
      );

      const body = (await response.json()) as { message?: string } & ApiError;
      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível salvar.");
        if (body.error?.fieldErrors) setFieldErrors(body.error.fieldErrors);
        return;
      }

      await onSaved(isEdit ? "Plano atualizado." : "Plano criado.");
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
      title={isEdit ? "Editar plano" : "Novo plano"}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" form="plan-form" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Salvar
          </Button>
        </>
      }
    >
      <form id="plan-form" onSubmit={save} className="space-y-4" noValidate>
        {error ? <Alert variant="error">{error}</Alert> : null}

        <FormField label="Nome" htmlFor="plan-name" error={fieldErrors.name?.[0]}>
          <Input
            id="plan-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </FormField>

        <FormField label="Descrição" htmlFor="plan-desc">
          <Textarea
            id="plan-desc"
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-3">
          <FormField label="Preço mensal (R$)" htmlFor="plan-price" error={fieldErrors.priceCents?.[0]}>
            <Input
              id="plan-price"
              inputMode="decimal"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              required
            />
          </FormField>

          <FormField label="Serviços inclusos" htmlFor="plan-included" error={fieldErrors.includedServices?.[0]}>
            <Input
              id="plan-included"
              type="number"
              min={1}
              value={included}
              onChange={(event) => setIncluded(event.target.value)}
            />
          </FormField>

          <FormField label="Duração (dias)" htmlFor="plan-duration">
            <Input
              id="plan-duration"
              type="number"
              min={1}
              max={366}
              value={duration}
              onChange={(event) => setDuration(event.target.value)}
            />
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Desconto em produtos (%)"
            htmlFor="plan-discount"
            hint="Aplicado manualmente no balcão nesta fase."
          >
            <Input
              id="plan-discount"
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={discount}
              onChange={(event) => setDiscount(event.target.value)}
            />
          </FormField>

          <Switch
            id="plan-priority"
            checked={priority}
            onChange={setPriority}
            label="Agendamento prioritário"
            description="Benefício exibido ao cliente."
          />
        </div>

        <FormField label="Benefícios adicionais" htmlFor="plan-benefits" hint="Um por linha.">
          <Textarea
            id="plan-benefits"
            rows={3}
            value={benefits}
            onChange={(event) => setBenefits(event.target.value)}
          />
        </FormField>

        <div>
          <p className="text-sm font-medium text-ink-100">Serviços permitidos</p>
          <p className="text-xs text-ink-400">
            Nenhum marcado = todos os serviços. Marcar restringe o benefício.
          </p>
          <div className="mt-2 max-h-48 overflow-y-auto rounded-md border border-ink-700">
            {services.map((service) => (
              <label
                key={service.id}
                className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-ink-800"
              >
                <input
                  type="checkbox"
                  checked={serviceIds.includes(service.id)}
                  onChange={() => toggleService(service.id)}
                  className="size-4 accent-[var(--color-brass-500)]"
                />
                <span className="text-cream-100">{service.name}</span>
              </label>
            ))}
          </div>
        </div>

        <Switch
          id="plan-active"
          checked={isActive}
          onChange={setIsActive}
          label="Plano ativo"
          description="Inativo não aparece para novos clientes."
        />
      </form>
    </Modal>
  );
}
