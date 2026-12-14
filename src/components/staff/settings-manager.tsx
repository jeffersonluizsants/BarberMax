"use client";

import { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import type { HourRow, SettingsView } from "@/server/services/settings-service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Switch, Textarea } from "@/components/ui/select";
import { FormField } from "@/components/ui/field";
import { Alert } from "@/components/ui/card";
import { parseMoneyToCents, centsToInput } from "@/domain/money";
import { cn } from "@/lib/utils";

const WEEKDAYS = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

type ApiError = { error?: { message: string; fieldErrors?: Record<string, string[]> } };

export function SettingsManager({
  settings,
  professionals,
}: {
  settings: SettingsView;
  professionals: { id: string; displayName: string }[];
}) {
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  return (
    <div className="space-y-10">
      <div>
        <p className="label-eyebrow">Operação</p>
        <h1 className="mt-1.5 font-display text-3xl text-cream-50">Configurações</h1>
        <p className="mt-1 text-sm text-ink-400">
          Dados da barbearia, regras de agendamento e horários de funcionamento.
        </p>
      </div>

      {feedback ? (
        <Alert variant={feedback.tone === "success" ? "success" : "error"}>
          {feedback.text}
        </Alert>
      ) : null}

      <BusinessDataForm settings={settings} onResult={setFeedback} />
      <HoursEditor professionals={professionals} onResult={setFeedback} />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function BusinessDataForm({
  settings,
  onResult,
}: {
  settings: SettingsView;
  onResult: (result: { tone: "success" | "error"; text: string }) => void;
}) {
  const [form, setForm] = useState({
    tradeName: settings.tradeName,
    legalName: settings.legalName ?? "",
    document: settings.document ?? "",
    phone: settings.phone ?? "",
    whatsapp: settings.whatsapp ?? "",
    email: settings.email ?? "",
    addressStreet: settings.addressStreet ?? "",
    addressNumber: settings.addressNumber ?? "",
    addressComplement: settings.addressComplement ?? "",
    addressDistrict: settings.addressDistrict ?? "",
    addressCity: settings.addressCity ?? "",
    addressState: settings.addressState ?? "",
    addressZip: settings.addressZip ?? "",
    timezone: settings.timezone,
    slotGranularityMin: String(settings.slotGranularityMin),
    minLeadTimeMin: String(settings.minLeadTimeMin),
    maxAdvanceDays: String(settings.maxAdvanceDays),
    cancelMinHours: String(settings.cancelMinHours),
    rescheduleMinHours: String(settings.rescheduleMinHours),
    noShowFee: centsToInput(settings.noShowFeeCents),
    orderReservationTtlHours: String(settings.orderReservationTtlHours),
    aboutText: settings.aboutText ?? "",
  });

  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});

    const noShowFeeCents = parseMoneyToCents(form.noShowFee || "0");
    if (noShowFeeCents === null) {
      setFieldErrors({ noShowFeeCents: ["Valor inválido."] });
      return;
    }

    const payload = {
      ...form,
      legalName: form.legalName || null,
      document: form.document || null,
      phone: form.phone || null,
      whatsapp: form.whatsapp || null,
      email: form.email || null,
      addressStreet: form.addressStreet || null,
      addressNumber: form.addressNumber || null,
      addressComplement: form.addressComplement || null,
      addressDistrict: form.addressDistrict || null,
      addressCity: form.addressCity || null,
      addressState: form.addressState || null,
      addressZip: form.addressZip || null,
      aboutText: form.aboutText || null,
      slotGranularityMin: Number(form.slotGranularityMin),
      minLeadTimeMin: Number(form.minLeadTimeMin),
      maxAdvanceDays: Number(form.maxAdvanceDays),
      cancelMinHours: Number(form.cancelMinHours),
      rescheduleMinHours: Number(form.rescheduleMinHours),
      noShowFeeCents,
      orderReservationTtlHours: Number(form.orderReservationTtlHours),
    };

    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = (await response.json()) as ApiError;
      if (!response.ok) {
        onResult({
          tone: "error",
          text: body.error?.message ?? "Não foi possível salvar.",
        });
        if (body.error?.fieldErrors) setFieldErrors(body.error.fieldErrors);
        return;
      }

      onResult({ tone: "success", text: "Configurações salvas." });
    } catch {
      onResult({ tone: "error", text: "Falha de conexão." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-5 sm:p-6">
      <h2 className="font-display text-xl text-cream-50">Dados da barbearia</h2>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Nome fantasia" htmlFor="tradeName" error={fieldErrors.tradeName?.[0]}>
            <Input
              id="tradeName"
              value={form.tradeName}
              onChange={(e) => set("tradeName", e.target.value)}
              required
            />
          </FormField>
          <FormField label="Razão social" htmlFor="legalName">
            <Input
              id="legalName"
              value={form.legalName}
              onChange={(e) => set("legalName", e.target.value)}
            />
          </FormField>
          <FormField label="CNPJ / CPF" htmlFor="document">
            <Input
              id="document"
              value={form.document}
              onChange={(e) => set("document", e.target.value)}
            />
          </FormField>
          <FormField label="Telefone" htmlFor="phone">
            <Input
              id="phone"
              value={form.phone}
              onChange={(e) => set("phone", e.target.value)}
            />
          </FormField>
          <FormField label="WhatsApp" htmlFor="whatsapp">
            <Input
              id="whatsapp"
              value={form.whatsapp}
              onChange={(e) => set("whatsapp", e.target.value)}
            />
          </FormField>
          <FormField label="E-mail" htmlFor="email" error={fieldErrors.email?.[0]}>
            <Input
              id="email"
              type="email"
              value={form.email}
              onChange={(e) => set("email", e.target.value)}
            />
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <FormField label="Rua" htmlFor="street" className="sm:col-span-2">
            <Input
              id="street"
              value={form.addressStreet}
              onChange={(e) => set("addressStreet", e.target.value)}
            />
          </FormField>
          <FormField label="Número" htmlFor="number">
            <Input
              id="number"
              value={form.addressNumber}
              onChange={(e) => set("addressNumber", e.target.value)}
            />
          </FormField>
          <FormField label="Bairro" htmlFor="district">
            <Input
              id="district"
              value={form.addressDistrict}
              onChange={(e) => set("addressDistrict", e.target.value)}
            />
          </FormField>
          <FormField label="Cidade" htmlFor="city">
            <Input
              id="city"
              value={form.addressCity}
              onChange={(e) => set("addressCity", e.target.value)}
            />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="UF" htmlFor="state" error={fieldErrors.addressState?.[0]}>
              <Input
                id="state"
                value={form.addressState}
                onChange={(e) => set("addressState", e.target.value.toUpperCase())}
                maxLength={2}
              />
            </FormField>
            <FormField label="CEP" htmlFor="zip">
              <Input
                id="zip"
                value={form.addressZip}
                onChange={(e) => set("addressZip", e.target.value)}
              />
            </FormField>
          </div>
        </div>

        <div className="rule-brass my-2 h-px" aria-hidden />

        <h3 className="font-display text-lg text-cream-50">Regras de agendamento</h3>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField
            label="Intervalo entre horários (min)"
            htmlFor="granularity"
            hint="Ex.: 15 gera 09:00, 09:15, 09:30…"
            error={fieldErrors.slotGranularityMin?.[0]}
          >
            <Input
              id="granularity"
              type="number"
              min={5}
              max={60}
              step={5}
              value={form.slotGranularityMin}
              onChange={(e) => set("slotGranularityMin", e.target.value)}
            />
          </FormField>

          <FormField
            label="Antecedência mínima (min)"
            htmlFor="lead"
            hint="Tempo mínimo antes do horário."
            error={fieldErrors.minLeadTimeMin?.[0]}
          >
            <Input
              id="lead"
              type="number"
              min={0}
              step={15}
              value={form.minLeadTimeMin}
              onChange={(e) => set("minLeadTimeMin", e.target.value)}
            />
          </FormField>

          <FormField
            label="Agenda aberta por (dias)"
            htmlFor="advance"
            error={fieldErrors.maxAdvanceDays?.[0]}
          >
            <Input
              id="advance"
              type="number"
              min={1}
              max={365}
              value={form.maxAdvanceDays}
              onChange={(e) => set("maxAdvanceDays", e.target.value)}
            />
          </FormField>

          <FormField
            label="Cancelar com antecedência (h)"
            htmlFor="cancel"
            error={fieldErrors.cancelMinHours?.[0]}
          >
            <Input
              id="cancel"
              type="number"
              min={0}
              value={form.cancelMinHours}
              onChange={(e) => set("cancelMinHours", e.target.value)}
            />
          </FormField>

          <FormField
            label="Reagendar com antecedência (h)"
            htmlFor="reschedule"
            error={fieldErrors.rescheduleMinHours?.[0]}
          >
            <Input
              id="reschedule"
              type="number"
              min={0}
              value={form.rescheduleMinHours}
              onChange={(e) => set("rescheduleMinHours", e.target.value)}
            />
          </FormField>

          <FormField
            label="Taxa de falta"
            htmlFor="noshow"
            hint="Informativo; cobrança é manual."
            error={fieldErrors.noShowFeeCents?.[0]}
          >
            <Input
              id="noshow"
              inputMode="decimal"
              value={form.noShowFee}
              onChange={(e) => set("noShowFee", e.target.value)}
            />
          </FormField>

          <FormField
            label="Reserva de pedidos (h)"
            htmlFor="order-ttl"
            hint="Tempo que o estoque fica reservado até a retirada."
            error={fieldErrors.orderReservationTtlHours?.[0]}
          >
            <Input
              id="order-ttl"
              type="number"
              min={1}
              max={720}
              value={form.orderReservationTtlHours}
              onChange={(e) => set("orderReservationTtlHours", e.target.value)}
            />
          </FormField>
        </div>

        <FormField label="Fuso horário" htmlFor="timezone" error={fieldErrors.timezone?.[0]}>
          <Select
            id="timezone"
            value={form.timezone}
            onChange={(e) => set("timezone", e.target.value)}
          >
            <option value="America/Bahia">America/Bahia (Salvador, Feira de Santana)</option>
            <option value="America/Sao_Paulo">America/Sao_Paulo</option>
            <option value="America/Recife">America/Recife</option>
            <option value="America/Fortaleza">America/Fortaleza</option>
            <option value="America/Manaus">America/Manaus</option>
          </Select>
        </FormField>

        <FormField label="Sobre a barbearia" htmlFor="about">
          <Textarea
            id="about"
            rows={3}
            value={form.aboutText}
            onChange={(e) => set("aboutText", e.target.value)}
            maxLength={3000}
          />
        </FormField>

        <Button type="submit" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
          Salvar configurações
        </Button>
      </form>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function HoursEditor({
  professionals,
  onResult,
}: {
  professionals: { id: string; displayName: string }[];
  onResult: (result: { tone: "success" | "error"; text: string }) => void;
}) {
  const [scope, setScope] = useState<string>("");
  const [hours, setHours] = useState<HourRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const params = new URLSearchParams();
        if (scope) params.set("professionalId", scope);
        const response = await fetch(`/api/v1/admin/hours?${params.toString()}`);
        const body = (await response.json()) as { hours: HourRow[] };
        if (!cancelled) setHours(body.hours);
      } catch {
        if (!cancelled) setError("Não foi possível carregar os horários.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [scope]);

  function patch(weekday: number, changes: Partial<HourRow>) {
    setHours((current) =>
      (current ?? []).map((row) =>
        row.weekday === weekday ? { ...row, ...changes } : row,
      ),
    );
  }

  async function handleSave() {
    if (!hours) return;
    setBusy(true);
    setError(null);

    try {
      const response = await fetch("/api/v1/admin/hours", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          professionalId: scope || null,
          hours: hours.map((row) => ({
            weekday: row.weekday,
            isOpen: row.isOpen,
            openTime: row.openTime,
            closeTime: row.closeTime,
            breakStart: row.isOpen ? row.breakStart : null,
            breakEnd: row.isOpen ? row.breakEnd : null,
          })),
        }),
      });

      const body = (await response.json()) as ApiError;
      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível salvar os horários.");
        return;
      }

      onResult({ tone: "success", text: "Horários atualizados." });
    } catch {
      setError("Falha de conexão.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-cream-50">Horário de funcionamento</h2>
          <p className="mt-1 text-sm text-ink-400">
            Define quando o cliente pode agendar.
          </p>
        </div>

        <div className="w-full sm:w-64">
          <Select value={scope} onChange={(event) => setScope(event.target.value)}>
            <option value="">Regra geral (todos)</option>
            {professionals.map((professional) => (
              <option key={professional.id} value={professional.id}>
                {professional.displayName}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {error ? (
        <div className="mt-4">
          <Alert variant="error">{error}</Alert>
        </div>
      ) : null}

      {loading || !hours ? (
        <div className="flex items-center gap-2 py-8 text-sm text-ink-400">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Carregando…
        </div>
      ) : (
        <div className="mt-5 space-y-2">
          {hours.map((row) => (
            <div
              key={row.weekday}
              className={cn(
                "grid items-center gap-2 rounded-lg border border-ink-700 p-2.5",
                "sm:grid-cols-[9rem_auto_1fr]",
                !row.isOpen && "opacity-60",
              )}
            >
              <label className="flex cursor-pointer items-center gap-2 text-sm text-cream-100">
                <input
                  type="checkbox"
                  checked={row.isOpen}
                  onChange={(event) => patch(row.weekday, { isOpen: event.target.checked })}
                  className="size-4 rounded border-ink-600 bg-ink-900 accent-brass-500"
                />
                {WEEKDAYS[row.weekday]}
              </label>

              {row.isOpen ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    type="time"
                    value={row.openTime}
                    onChange={(event) => patch(row.weekday, { openTime: event.target.value })}
                    className="w-32"
                    aria-label={`Abertura ${WEEKDAYS[row.weekday]}`}
                  />
                  <span className="text-xs text-ink-500">até</span>
                  <Input
                    type="time"
                    value={row.closeTime}
                    onChange={(event) => patch(row.weekday, { closeTime: event.target.value })}
                    className="w-32"
                    aria-label={`Fechamento ${WEEKDAYS[row.weekday]}`}
                  />
                </div>
              ) : (
                <span className="text-xs text-ink-500">Fechado</span>
              )}

              {row.isOpen ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-ink-500">Pausa</span>
                  <Input
                    type="time"
                    value={row.breakStart ?? ""}
                    onChange={(event) =>
                      patch(row.weekday, { breakStart: event.target.value || null })
                    }
                    className="w-32"
                    aria-label={`Início da pausa ${WEEKDAYS[row.weekday]}`}
                  />
                  <Input
                    type="time"
                    value={row.breakEnd ?? ""}
                    onChange={(event) =>
                      patch(row.weekday, { breakEnd: event.target.value || null })
                    }
                    className="w-32"
                    aria-label={`Fim da pausa ${WEEKDAYS[row.weekday]}`}
                  />
                  <button
                    type="button"
                    onClick={() => patch(row.weekday, { breakStart: null, breakEnd: null })}
                    className="text-xs text-ink-500 underline-offset-2 hover:text-ink-300 hover:underline"
                  >
                    remover
                  </button>
                </div>
              ) : (
                <span />
              )}
            </div>
          ))}

          <div className="pt-2">
            <Button onClick={handleSave} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
              Salvar horários
            </Button>
          </div>

          {scope ? (
            <p className="text-xs text-ink-500">
              Estes horários substituem a regra geral apenas para{" "}
              {professionals.find((p) => p.id === scope)?.displayName}.
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
