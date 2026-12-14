"use client";

import { useState } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import type { LoyaltyRewardRow } from "@/server/services/loyalty-service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Switch, Textarea } from "@/components/ui/select";
import { FormField } from "@/components/ui/field";
import { Alert, Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { formatCents } from "@/lib/format";

type ApiError = { error?: { message: string; fieldErrors?: Record<string, string[]> } };

const KIND_LABEL: Record<string, string> = {
  DISCOUNT: "Desconto",
  FREE_SERVICE: "Serviço grátis",
  PRODUCT: "Produto",
  KIT: "Kit",
  CUSTOM: "Personalizado",
};

export function RewardsManager({
  initial,
  services,
}: {
  initial: LoyaltyRewardRow[];
  services: { id: string; name: string }[];
}) {
  const [rewards, setRewards] = useState(initial);
  const [editing, setEditing] = useState<LoyaltyRewardRow | "new" | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function reload() {
    const response = await fetch("/api/v1/admin/loyalty/rewards?all=1");
    if (!response.ok) return;
    const body = (await response.json()) as { rewards: LoyaltyRewardRow[] };
    setRewards(body.rewards);
  }

  async function remove(reward: LoyaltyRewardRow) {
    if (!window.confirm(`Desativar a recompensa "${reward.name}"? O histórico é preservado.`)) {
      return;
    }

    setBusy(reward.id);
    setFeedback(null);
    setError(null);
    try {
      const response = await fetch(`/api/v1/admin/loyalty/rewards/${reward.id}`, {
        method: "DELETE",
      });
      const body = (await response.json()) as { message?: string } & ApiError;

      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível desativar.");
        return;
      }

      setFeedback(body.message ?? "Recompensa desativada.");
      await reload();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Fidelidade</p>
          <h1 className="mt-1.5 font-display text-3xl text-cream-50">Recompensas</h1>
          <p className="mt-1 text-sm text-ink-400">
            {rewards.filter((reward) => reward.isActive).length} ativa(s) de{" "}
            {rewards.length}
          </p>
        </div>

        <Button onClick={() => setEditing("new")}>
          <Plus aria-hidden />
          Nova recompensa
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

      <Card className="mt-6 overflow-hidden">
        {rewards.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-ink-400">
            Nenhuma recompensa cadastrada.
          </p>
        ) : (
          <ul className="divide-y divide-ink-800">
            {rewards.map((reward) => (
              <li
                key={reward.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className={reward.isActive ? "min-w-0" : "min-w-0 opacity-60"}>
                  <p className="text-sm text-cream-100">{reward.name}</p>
                  <p className="text-xs text-ink-400">
                    {KIND_LABEL[reward.kind] ?? reward.kind} ·{" "}
                    {reward.costPoints} pts
                    {reward.valueCents ? ` · ${formatCents(reward.valueCents)}` : ""}
                    {reward.redemptionCount > 0
                      ? ` · ${reward.redemptionCount} resgate(s)`
                      : ""}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {!reward.isActive ? (
                    <span className="rounded-full bg-ink-800 px-2 py-0.5 text-[0.6875rem] text-ink-400">
                      Inativa
                    </span>
                  ) : null}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setEditing(reward)}
                  >
                    <Pencil aria-hidden />
                    Editar
                  </Button>
                  {reward.isActive ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy === reward.id}
                      onClick={() => void remove(reward)}
                    >
                      {busy === reward.id ? (
                        <Loader2 className="animate-spin" aria-hidden />
                      ) : (
                        <Trash2 aria-hidden />
                      )}
                      Desativar
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {editing ? (
        <RewardFormModal
          reward={editing === "new" ? null : editing}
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

function RewardFormModal({
  reward,
  services,
  onClose,
  onSaved,
}: {
  reward: LoyaltyRewardRow | null;
  services: { id: string; name: string }[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const isEdit = Boolean(reward);
  const [name, setName] = useState(reward?.name ?? "");
  const [description, setDescription] = useState(reward?.description ?? "");
  const [costPoints, setCostPoints] = useState(String(reward?.costPoints ?? 50));
  const [kind, setKind] = useState(reward?.kind ?? "CUSTOM");
  const [valueCents, setValueCents] = useState(
    reward?.valueCents ? (reward.valueCents / 100).toFixed(2) : "",
  );
  const [serviceId, setServiceId] = useState(reward?.serviceId ?? "");
  const [isActive, setIsActive] = useState(reward?.isActive ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});

    const value = valueCents.trim()
      ? Math.round(Number(valueCents.replace(",", ".")) * 100)
      : null;

    try {
      const response = await fetch(
        isEdit
          ? `/api/v1/admin/loyalty/rewards/${reward!.id}`
          : "/api/v1/admin/loyalty/rewards",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim() || null,
            costPoints: Number(costPoints),
            kind,
            valueCents: value,
            serviceId: serviceId || null,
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

      await onSaved(isEdit ? "Recompensa atualizada." : "Recompensa criada.");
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
      title={isEdit ? "Editar recompensa" : "Nova recompensa"}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" form="reward-form" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Salvar
          </Button>
        </>
      }
    >
      <form id="reward-form" onSubmit={save} className="space-y-4" noValidate>
        {error ? <Alert variant="error">{error}</Alert> : null}

        <FormField label="Nome" htmlFor="r-name" error={fieldErrors.name?.[0]}>
          <Input
            id="r-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </FormField>

        <FormField label="Descrição" htmlFor="r-description">
          <Textarea
            id="r-description"
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={2000}
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Custo em pontos"
            htmlFor="r-cost"
            error={fieldErrors.costPoints?.[0]}
          >
            <Input
              id="r-cost"
              type="number"
              min={1}
              value={costPoints}
              onChange={(event) => setCostPoints(event.target.value)}
            />
          </FormField>

          <FormField label="Tipo" htmlFor="r-kind">
            <Select
              id="r-kind"
              value={kind}
              onChange={(event) => setKind(event.target.value)}
            >
              {Object.entries(KIND_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Valor de referência (R$)"
            htmlFor="r-value"
            hint="Opcional. Ex.: desconto de R$ 10,00."
          >
            <Input
              id="r-value"
              inputMode="decimal"
              value={valueCents}
              onChange={(event) => setValueCents(event.target.value)}
              placeholder="10,00"
            />
          </FormField>

          <FormField label="Serviço vinculado" htmlFor="r-service">
            <Select
              id="r-service"
              value={serviceId}
              onChange={(event) => setServiceId(event.target.value)}
            >
              <option value="">Nenhum</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <Switch
          id="r-active"
          checked={isActive}
          onChange={setIsActive}
          label="Recompensa ativa"
          description="Inativa não aparece para o cliente."
        />
      </form>
    </Modal>
  );
}
