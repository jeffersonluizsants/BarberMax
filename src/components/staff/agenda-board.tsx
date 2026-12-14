"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Ban,
  CalendarClock,
} from "lucide-react";
import type { AppointmentSummary } from "@/server/services/appointment-service";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/field";
import { Alert } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import {
  formatCents,
  formatDateTimePtBr,
  formatDuration,
  formatTimeRange,
  toLocalTimeString,
} from "@/lib/format";
import { centsToInput, parseMoneyToCents } from "@/domain/money";
import { PAYMENT_METHOD_LABEL } from "@/lib/validations/finance";
import { cn } from "@/lib/utils";

export type AgendaView = "day" | "week" | "month";

export type AgendaData = {
  view: AgendaView;
  reference: string;
  label: string;
  timezone: string;
  days: string[];
  appointments: AppointmentSummary[];
  professionals: { id: string; displayName: string }[];
  services: { id: string; name: string; durationMin: number; priceCents: number }[];
  /** Pode criar, reagendar, bloquear e cancelar. */
  canManage: boolean;
  /** Pode confirmar/iniciar/concluir (barbeiro: só os próprios). */
  canTransition: boolean;
  /** Pode registrar pagamento na conclusão. */
  canHandlePayment: boolean;
  /** Pode filtrar a agenda por profissional. */
  canFilter: boolean;
  filterProfessionalId: string | null;
};

type ModalKind = "new" | "block" | "reschedule" | null;

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

export function AgendaBoard({ data }: { data: AgendaData }) {
  const router = useRouter();
  const [modal, setModal] = useState<ModalKind>(null);
  const [rescheduleTarget, setRescheduleTarget] = useState<AppointmentSummary | null>(null);
  const [completionTarget, setCompletionTarget] = useState<AppointmentSummary | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const byDate = useMemo(() => {
    const map = new Map<string, AppointmentSummary[]>();
    for (const appointment of data.appointments) {
      const date = toLocalDateString(appointment.startsAt, data.timezone);
      const list = map.get(date) ?? [];
      list.push(appointment);
      map.set(date, list);
    }
    return map;
  }, [data.appointments, data.timezone]);

  const navigate = useCallback(
    (delta: number) => {
      const params = new URLSearchParams({
        view: data.view,
        date: shiftReference(data.view, data.reference, delta),
      });
      router.push(`/painel/agenda?${params.toString()}`);
    },
    [data.view, data.reference, router],
  );

  const setView = useCallback(
    (view: AgendaView) => {
      router.push(`/painel/agenda?view=${view}&date=${data.reference}`);
    },
    [data.reference, router],
  );

  const setProfessional = useCallback(
    (professionalId: string) => {
      const params = new URLSearchParams({
        view: data.view,
        date: data.reference,
      });
      if (professionalId) params.set("professionalId", professionalId);
      router.push(`/painel/agenda?${params.toString()}`);
    },
    [data.view, data.reference, router],
  );

  async function transition(
    appointmentId: string,
    target: string,
    payment?: { method?: string; markPaid?: boolean; amountCents?: number | null },
    useStampRewardId?: string | null,
    useSubscriptionId?: string | null,
  ) {
    setBusyId(appointmentId);
    setFeedback(null);
    try {
      const response = await fetch(
        `/api/v1/admin/appointments/${appointmentId}/transition`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            target,
            ...(payment ? { payment } : {}),
            ...(useStampRewardId ? { useStampRewardId } : {}),
            ...(useSubscriptionId ? { useSubscriptionId } : {}),
          }),
        },
      );

      const body = (await response.json()) as {
        error?: { message: string };
        message?: string;
      };

      if (!response.ok) {
        setFeedback(body.error?.message ?? "Não foi possível atualizar.");
        return;
      }

      if (body.message) setFeedback(body.message);
      router.refresh();
    } catch {
      setFeedback("Falha de conexão.");
    } finally {
      setBusyId(null);
    }
  }

  const activeStatuses = ["PENDING", "CONFIRMED", "IN_PROGRESS"];

  return (
    <div>
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="label-eyebrow">Agenda</p>
          <h1 className="mt-1.5 truncate font-display text-2xl text-cream-50 sm:text-3xl">
            {data.label}
          </h1>
          <p className="mt-1 text-sm text-ink-400">
            {data.appointments.filter((a) => activeStatuses.includes(a.status)).length}{" "}
            ativo(s)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.canFilter ? (
            <Select
              value={data.filterProfessionalId ?? ""}
              onChange={(event) => setProfessional(event.target.value)}
              aria-label="Filtrar por profissional"
              className="w-44"
            >
              <option value="">Todos os profissionais</option>
              {data.professionals.map((professional) => (
                <option key={professional.id} value={professional.id}>
                  {professional.displayName}
                </option>
              ))}
            </Select>
          ) : null}

          <div className="flex rounded-md border border-ink-600 p-0.5">
            {(["day", "week", "month"] as AgendaView[]).map((view) => (
              <button
                key={view}
                type="button"
                onClick={() => setView(view)}
                className={cn(
                  "rounded px-2.5 py-1.5 text-xs transition",
                  data.view === view
                    ? "bg-brass-500 text-ink-950"
                    : "text-ink-300 hover:text-cream-50",
                )}
              >
                {view === "day" ? "Dia" : view === "week" ? "Semana" : "Mês"}
              </button>
            ))}
          </div>

          <Button
            size="icon"
            variant="secondary"
            onClick={() => navigate(-1)}
            aria-label="Anterior"
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => router.push(`/painel/agenda?view=${data.view}`)}
          >
            Hoje
          </Button>
          <Button
            size="icon"
            variant="secondary"
            onClick={() => navigate(1)}
            aria-label="Próximo"
          >
            <ChevronRight aria-hidden />
          </Button>

          {data.canManage ? (
            <>
              <Button onClick={() => setModal("new")}>
                <CalendarPlus aria-hidden />
                <span className="hidden sm:inline">Agendar</span>
              </Button>
              <Button variant="secondary" onClick={() => setModal("block")}>
                <Ban aria-hidden />
                <span className="hidden sm:inline">Bloquear</span>
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <div className="mt-4">
          <Alert variant="error">{feedback}</Alert>
        </div>
      ) : null}

      {/* Visão diária / semanal */}
      {data.view !== "month" ? (
        <div
          className={cn(
            "mt-6 grid gap-3",
            data.view === "week" ? "lg:grid-cols-7" : "grid-cols-1",
          )}
        >
          {data.days.map((day) => {
            const list = byDate.get(day) ?? [];
            const active = list.filter((a) => activeStatuses.includes(a.status));
            const isToday = day === toLocalDateString(new Date(), data.timezone);

            return (
              <section
                key={day}
                className={cn(
                  "rounded-lg border bg-ink-900",
                  isToday ? "border-brass-500/50" : "border-ink-700",
                )}
              >
                <header className="flex items-center justify-between gap-2 border-b border-ink-800 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-[0.625rem] uppercase tracking-wide text-ink-500">
                      {WEEKDAYS[weekdayOf(day)]}
                    </p>
                    <p
                      className={cn(
                        "text-sm font-medium",
                        isToday ? "text-brass-300" : "text-cream-100",
                      )}
                    >
                      {day.slice(8, 10)}/{day.slice(5, 7)}
                    </p>
                  </div>
                  {active.length > 0 ? (
                    <span className="rounded-full bg-ink-800 px-2 py-0.5 text-[0.625rem] text-ink-300">
                      {active.length}
                    </span>
                  ) : null}
                </header>

                <div className="space-y-1.5 p-2">
                  {list.length === 0 ? (
                    <p className="px-1 py-3 text-center text-xs text-ink-600">
                      Livre
                    </p>
                  ) : (
                    list.map((appointment) => (
                      <AgendaItem
                        key={appointment.id}
                        appointment={appointment}
                        timezone={data.timezone}
                        busy={busyId === appointment.id}
                        compact={data.view === "week"}
                        canManage={data.canManage}
                        canTransition={data.canTransition}
                        onTransition={transition}
                        onReschedule={() => {
                          setRescheduleTarget(appointment);
                          setModal("reschedule");
                        }}
                        onComplete={() => setCompletionTarget(appointment)}
                      />
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <MonthGrid data={data} byDate={byDate} onPickDay={(day) => router.push(`/painel/agenda?view=day&date=${day}`)} />
      )}

      {modal === "new" ? (
        <NewAppointmentModal
          data={data}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            router.refresh();
          }}
        />
      ) : null}

      {modal === "block" ? (
        <BlockTimeModal
          data={data}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            router.refresh();
          }}
        />
      ) : null}

      {modal === "reschedule" && rescheduleTarget ? (
        <RescheduleModal
          appointment={rescheduleTarget}
          data={data}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            router.refresh();
          }}
        />
      ) : null}

      {completionTarget ? (
        <CompletionModal
          appointment={completionTarget}
          canHandlePayment={data.canHandlePayment}
          onClose={() => setCompletionTarget(null)}
          onConfirm={async (payment, useStampRewardId, useSubscriptionId) => {
            await transition(
              completionTarget.id,
              "COMPLETED",
              payment,
              useStampRewardId,
              useSubscriptionId,
            );
            setCompletionTarget(null);
          }}
        />
      ) : null}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function AgendaItem({
  appointment,
  timezone,
  busy,
  compact,
  canManage,
  canTransition,
  onTransition,
  onReschedule,
  onComplete,
}: {
  appointment: AppointmentSummary;
  timezone: string;
  busy: boolean;
  compact: boolean;
  canManage: boolean;
  canTransition: boolean;
  onTransition: (id: string, target: string) => void;
  onReschedule: () => void;
  onComplete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const canAct = canTransition && ["PENDING", "CONFIRMED", "IN_PROGRESS"].includes(appointment.status);

  return (
    <div className="rounded-md border border-ink-700 bg-ink-950/40">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-2.5 py-2 text-left"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs text-brass-300">
            {formatTimeRange(appointment.startsAt, appointment.endsAt, timezone).split("–")[0]}
          </span>
          <span className="text-[0.625rem] text-ink-500">
            {formatDuration(appointment.durationMin)}
          </span>
        </div>
        <p className={cn("mt-0.5 truncate text-sm text-cream-100", compact && "text-xs")}>
          {appointment.customerName}
        </p>
        <p className="truncate text-[0.6875rem] text-ink-400">{appointment.serviceName}</p>
        {!compact ? null : (
          <div className="mt-1">
            <StatusBadge status={appointment.status} />
          </div>
        )}
      </button>

      {open ? (
        <div className="border-t border-ink-800 px-2.5 py-2">
          <div className="flex items-center justify-between gap-2 text-xs text-ink-400">
            <span>{formatCents(appointment.priceCents)}</span>
            <StatusBadge status={appointment.status} />
          </div>
          <p className="mt-1 text-xs text-ink-400">
            {appointment.customerPhone} · {appointment.professionalName}
          </p>

          {appointment.notes ? (
            <p className="mt-1.5 rounded bg-ink-800 px-2 py-1 text-[0.6875rem] text-ink-300">
              {appointment.notes}
            </p>
          ) : null}

          {canAct ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {appointment.status === "PENDING" ? (
                <Button size="sm" disabled={busy} onClick={() => onTransition(appointment.id, "CONFIRMED")}>
                  Confirmar
                </Button>
              ) : null}
              {appointment.status === "CONFIRMED" ? (
                <Button size="sm" disabled={busy} onClick={() => onTransition(appointment.id, "IN_PROGRESS")}>
                  Chegou
                </Button>
              ) : null}
              {appointment.status === "IN_PROGRESS" ? (
                <Button size="sm" disabled={busy} onClick={onComplete}>
                  Concluir
                </Button>
              ) : null}

              {canManage ? (
                <Button size="sm" variant="secondary" disabled={busy} onClick={onReschedule}>
                  <CalendarClock aria-hidden />
                  Reagendar
                </Button>
              ) : null}

              {canManage ? (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => onTransition(appointment.id, "CANCELED")}
                  >
                    Cancelar
                  </Button>

                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => onTransition(appointment.id, "NO_SHOW")}
                  >
                    Faltou
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function MonthGrid({
  data,
  byDate,
  onPickDay,
}: {
  data: AgendaData;
  byDate: Map<string, AppointmentSummary[]>;
  onPickDay: (day: string) => void;
}) {
  const monthKey = data.reference.slice(0, 7);

  return (
    <div className="mt-6 overflow-hidden rounded-lg border border-ink-700">
      <div className="grid grid-cols-7 border-b border-ink-800 bg-ink-900">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="px-2 py-2 text-center text-[0.625rem] uppercase tracking-wide text-ink-500"
          >
            {day}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7">
        {data.days.map((day) => {
          const list = byDate.get(day) ?? [];
          const inMonth = day.startsWith(monthKey);
          const isToday = day === toLocalDateString(new Date(), data.timezone);
          const active = list.filter((a) =>
            ["PENDING", "CONFIRMED", "IN_PROGRESS"].includes(a.status),
          );

          return (
            <button
              key={day}
              type="button"
              onClick={() => onPickDay(day)}
              className={cn(
                "min-h-20 border-b border-r border-ink-800 p-1.5 text-left align-top transition hover:bg-ink-800",
                !inMonth && "bg-ink-950/50",
              )}
            >
              <span
                className={cn(
                  "inline-grid size-6 place-items-center rounded-full text-xs",
                  isToday && "bg-brass-500 font-semibold text-ink-950",
                  !isToday && inMonth && "text-cream-100",
                  !inMonth && "text-ink-600",
                )}
              >
                {day.slice(8, 10)}
              </span>

              {active.length > 0 ? (
                <div className="mt-1 space-y-0.5">
                  {active.slice(0, 2).map((appointment) => (
                    <p
                      key={appointment.id}
                      className="truncate rounded bg-brass-500/15 px-1 text-[0.625rem] text-brass-200"
                    >
                      {toLocalTimeString(new Date(appointment.startsAt), data.timezone)}{" "}
                      {appointment.customerName.split(" ")[0]}
                    </p>
                  ))}
                  {active.length > 2 ? (
                    <p className="px-1 text-[0.625rem] text-ink-400">
                      +{active.length - 2}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Modais
// ─────────────────────────────────────────────────────────────────────────────

type ApiError = { error?: { message: string; fieldErrors?: Record<string, string[]> } };

function NewAppointmentModal({
  data,
  onClose,
  onSaved,
}: {
  data: AgendaData;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [customerQuery, setCustomerQuery] = useState("");
  const [customers, setCustomers] = useState<{ id: string; name: string; phone: string }[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [serviceId, setServiceId] = useState(data.services[0]?.id ?? "");
  const [professionalId, setProfessionalId] = useState(
    data.professionals[0]?.id ?? "",
  );
  const [date, setDate] = useState(data.reference);
  const [slots, setSlots] = useState<{ startsAt: string; label: string }[]>([]);
  const [slot, setSlot] = useState("");
  const [notes, setNotes] = useState("");
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Carrega os horários automaticamente ao abrir e quando muda dia/serviço.
  useEffect(() => {
    if (!serviceId || !professionalId || !date) return;

    let cancelled = false;
    setLoadingSlots(true);
    setSlot("");

    (async () => {
      try {
        const params = new URLSearchParams({
          serviceId,
          professionalId,
          date,
        });
        const response = await fetch(`/api/v1/admin/availability?${params.toString()}`);
        const body = (await response.json()) as {
          slots?: { startsAt: string; label: string }[];
        };
        if (!cancelled) setSlots(body.slots ?? []);
      } catch {
        if (!cancelled) setSlots([]);
      } finally {
        if (!cancelled) setLoadingSlots(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [serviceId, professionalId, date]);

  async function searchCustomers(value: string) {
    setCustomerQuery(value);
    const params = new URLSearchParams();
    if (value.trim()) params.set("q", value.trim());
    const response = await fetch(`/api/v1/admin/customers?${params.toString()}`);
    if (!response.ok) return;
    const body = (await response.json()) as {
      customers: { id: string; name: string; phone: string }[];
    };
    setCustomers(body.customers);
  }

  const service = data.services.find((s) => s.id === serviceId);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!customerId) {
      setError("Selecione o cliente.");
      return;
    }
    if (!slot) {
      setError("Selecione o horário.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId,
          serviceId,
          professionalId,
          startsAt: slot,
          notes: notes.trim() || null,
          status: "CONFIRMED",
        }),
      });

      const body = (await response.json()) as ApiError;
      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível agendar.");
        return;
      }
      onSaved();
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
      title="Novo agendamento"
      description="Para clientes que ligam ou chegam na barbearia."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" form="new-appointment" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Confirmar
          </Button>
        </>
      }
    >
      <form id="new-appointment" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? <Alert variant="error">{error}</Alert> : null}

        <FormField label="Cliente" htmlFor="customer" hint="Digite para buscar.">
          <div className="space-y-2">
            <Input
              placeholder="Nome ou telefone"
              value={customerQuery}
              onChange={(event) => void searchCustomers(event.target.value)}
            />
            <Select
              id="customer"
              value={customerId}
              onChange={(event) => setCustomerId(event.target.value)}
            >
              <option value="">Selecione o cliente</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name} — {customer.phone}
                </option>
              ))}
            </Select>
          </div>
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Serviço" htmlFor="service">
            <Select
              id="service"
              value={serviceId}
              onChange={(event) => setServiceId(event.target.value)}
            >
              {data.services.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({formatDuration(item.durationMin)})
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label="Profissional" htmlFor="professional">
            <Select
              id="professional"
              value={professionalId}
              onChange={(event) => setProfessionalId(event.target.value)}
            >
              {data.professionals.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.displayName}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Data" htmlFor="date">
            <Input
              id="date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </FormField>

          <FormField label="Horário" htmlFor="slot">
            <Select
              id="slot"
              value={slot}
              onChange={(event) => setSlot(event.target.value)}
              disabled={loadingSlots || slots.length === 0}
            >
              <option value="">
                {loadingSlots
                  ? "Carregando…"
                  : slots.length === 0
                    ? "Nenhum horário livre"
                    : "Selecione o horário"}
              </option>
              {slots.map((item) => (
                <option key={item.startsAt} value={item.startsAt}>
                  {item.label}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <FormField label="Observação" htmlFor="notes">
          <Input
            id="notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="opcional"
          />
        </FormField>

        {service ? (
          <p className="flex items-center gap-1.5 text-xs text-ink-400">
            <Clock className="size-3" aria-hidden />
            {formatDuration(service.durationMin)} · {formatCents(service.priceCents)}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

function BlockTimeModal({
  data,
  onClose,
  onSaved,
}: {
  data: AgendaData;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [professionalId, setProfessionalId] = useState(data.professionals[0]?.id ?? "");
  const [date, setDate] = useState(data.reference);
  const [start, setStart] = useState("12:00");
  const [end, setEnd] = useState("13:00");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    // Converte horário de parede (Bahia) para instante UTC usando o offset fixo.
    const startsAt = localWallClockToIso(date, start);
    const endsAt = localWallClockToIso(date, end);

    if (new Date(endsAt) <= new Date(startsAt)) {
      setError("O término deve ser depois do início.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ professionalId, startsAt, endsAt, reason }),
      });

      const body = (await response.json()) as ApiError;
      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível bloquear.");
        if (body.error?.fieldErrors?.reason) setError(body.error.fieldErrors.reason[0] ?? null);
        return;
      }
      onSaved();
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
      title="Bloquear horário"
      description="Almoço, folga, manutenção ou compromisso."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" form="block-form" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Bloquear
          </Button>
        </>
      }
    >
      <form id="block-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? <Alert variant="error">{error}</Alert> : null}

        <FormField label="Profissional" htmlFor="block-professional">
          <Select
            id="block-professional"
            value={professionalId}
            onChange={(event) => setProfessionalId(event.target.value)}
          >
            {data.professionals.map((item) => (
              <option key={item.id} value={item.id}>
                {item.displayName}
              </option>
            ))}
          </Select>
        </FormField>

        <FormField label="Data" htmlFor="block-date">
          <Input
            id="block-date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Início" htmlFor="block-start">
            <Input
              id="block-start"
              type="time"
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </FormField>
          <FormField label="Fim" htmlFor="block-end">
            <Input
              id="block-end"
              type="time"
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </FormField>
        </div>

        <FormField label="Motivo" htmlFor="block-reason">
          <Input
            id="block-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Almoço, curso, manutenção…"
            required
          />
        </FormField>
      </form>
    </Modal>
  );
}

function RescheduleModal({
  appointment,
  data,
  onClose,
  onSaved,
}: {
  appointment: AppointmentSummary;
  data: AgendaData;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(appointment.serviceDate);
  const [slots, setSlots] = useState<{ startsAt: string; label: string }[]>([]);
  const [slot, setSlot] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Carrega os horários ao abrir e sempre que a data muda.
  useEffect(() => {
    const service = data.services.find((s) => s.name === appointment.serviceName);
    const professional = data.professionals.find(
      (p) => p.displayName === appointment.professionalName,
    );

    if (!service || !professional) {
      setError("Não foi possível identificar serviço/profissional original.");
      return;
    }

    let cancelled = false;
    setLoading(true);
    setSlot("");

    (async () => {
      try {
        const params = new URLSearchParams({
          serviceId: service.id,
          professionalId: professional.id,
          date,
          exclude: appointment.id,
        });
        const response = await fetch(`/api/v1/admin/availability?${params.toString()}`);
        const body = (await response.json()) as {
          slots?: { startsAt: string; label: string }[];
        };
        if (!cancelled) setSlots(body.slots ?? []);
      } catch {
        if (!cancelled) setSlots([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [date, data.services, data.professionals, appointment]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!slot) {
      setError("Selecione o novo horário.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch(`/api/v1/appointments/${appointment.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startsAt: slot,
          reason: "Reagendado pela barbearia",
        }),
      });

      const body = (await response.json()) as ApiError;
      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível reagendar.");
        return;
      }
      onSaved();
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
      title="Reagendar atendimento"
      description={`${appointment.customerName} · ${appointment.serviceName}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" form="reschedule-form" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Confirmar
          </Button>
        </>
      }
    >
      <form id="reschedule-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? <Alert variant="error">{error}</Alert> : null}

        <Alert variant="info">
          O agendamento atual será marcado como <strong>reagendado</strong> e um
          novo será criado. O histórico é preservado.
        </Alert>

        <FormField label="Nova data" htmlFor="reschedule-date">
          <Input
            id="reschedule-date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </FormField>

        <FormField label="Novo horário" htmlFor="reschedule-slot">
          <Select
            id="reschedule-slot"
            value={slot}
            onChange={(event) => setSlot(event.target.value)}
            disabled={loading || slots.length === 0}
          >
            <option value="">
              {loading
                ? "Carregando…"
                : slots.length === 0
                  ? "Nenhum horário livre"
                  : "Selecione o horário"}
            </option>
            {slots.map((item) => (
              <option key={item.startsAt} value={item.startsAt}>
                {item.label}
              </option>
            ))}
          </Select>
        </FormField>
      </form>
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function CompletionModal({
  appointment,
  canHandlePayment,
  onClose,
  onConfirm,
}: {
  appointment: AppointmentSummary;
  canHandlePayment: boolean;
  onClose: () => void;
  onConfirm: (
    payment: {
      method: string;
      markPaid: boolean;
      amountCents: number;
    },
    useStampRewardId: string | null,
    useSubscriptionId: string | null,
  ) => Promise<void>;
}) {
  const [method, setMethod] = useState("CASH");
  const [markPaid, setMarkPaid] = useState(canHandlePayment);
  const [amount, setAmount] = useState(centsToInput(appointment.priceCents));
  const [stampRewards, setStampRewards] = useState<
    { id: string; label: string; cycleNumber: number }[]
  >([]);
  const [subscriptions, setSubscriptions] = useState<
    {
      subscriptionId: string;
      planName: string;
      included: number;
      used: number;
      remaining: number;
      eligible: boolean;
    }[]
  >([]);
  const [useStampRewardId, setUseStampRewardId] = useState("");
  const [useSubscriptionId, setUseSubscriptionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [rewardsResponse, subscriptionsResponse] = await Promise.all([
        fetch(`/api/v1/admin/loyalty/appointments/${appointment.id}/stamp-rewards`),
        fetch(`/api/v1/admin/subscriptions/appointments/${appointment.id}/options`),
      ]);

      if (rewardsResponse.ok) {
        const body = (await rewardsResponse.json()) as {
          rewards: { id: string; label: string; cycleNumber: number }[];
        };
        if (!cancelled) setStampRewards(body.rewards);
      }

      if (subscriptionsResponse.ok) {
        const body = (await subscriptionsResponse.json()) as {
          options: {
            subscriptionId: string;
            planName: string;
            included: number;
            used: number;
            remaining: number;
            eligible: boolean;
          }[];
        };
        if (!cancelled) {
          setSubscriptions(
            body.options.filter(
              (option) => option.eligible && option.remaining > 0,
            ),
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [appointment.id]);

  const coveredByBenefit = Boolean(useStampRewardId || useSubscriptionId);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (coveredByBenefit || !canHandlePayment) {
      setBusy(true);
      try {
        await onConfirm(
          {
            method: "CASH",
            markPaid: coveredByBenefit ? true : false,
            amountCents: coveredByBenefit ? 0 : appointment.priceCents,
          },
          useStampRewardId || null,
          useSubscriptionId || null,
        );
      } catch {
        setError("Falha ao concluir.");
      } finally {
        setBusy(false);
      }
      return;
    }

    const amountCents = parseMoneyToCents(amount);
    if (amountCents === null) {
      setError("Informe um valor válido.");
      return;
    }

    setBusy(true);
    try {
      await onConfirm({ method, markPaid, amountCents }, null, null);
    } catch {
      setError("Falha ao concluir.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={onClose}
      title="Concluir atendimento"
      description={`${appointment.customerName} · ${appointment.serviceName}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" form="completion-form" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Concluir
          </Button>
        </>
      }
    >
      <form id="completion-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? <Alert variant="error">{error}</Alert> : null}

        {subscriptions.length > 0 ? (
          <FormField
            label="Usar assinatura do cliente"
            htmlFor="c-subscription"
            hint="O atendimento é registrado sem cobrança e consome uma utilização."
          >
            <Select
              id="c-subscription"
              value={useSubscriptionId}
              onChange={(event) => {
                setUseSubscriptionId(event.target.value);
                if (event.target.value) setUseStampRewardId("");
              }}
            >
              <option value="">Não usar</option>
              {subscriptions.map((option) => (
                <option key={option.subscriptionId} value={option.subscriptionId}>
                  {option.planName} — {option.remaining} de {option.included} restantes
                </option>
              ))}
            </Select>
          </FormField>
        ) : null}

        {stampRewards.length > 0 ? (
          <FormField
            label="Usar benefício do cartão fidelidade"
            htmlFor="c-stamp-reward"
            hint="O atendimento é registrado sem cobrança e o benefício é consumido."
          >
            <Select
              id="c-stamp-reward"
              value={useStampRewardId}
              onChange={(event) => {
                setUseStampRewardId(event.target.value);
                if (event.target.value) setUseSubscriptionId("");
              }}
            >
              <option value="">Não usar</option>
              {stampRewards.map((reward) => (
                <option key={reward.id} value={reward.id}>
                  {reward.label} (ciclo {reward.cycleNumber})
                </option>
              ))}
            </Select>
          </FormField>
        ) : null}

        {coveredByBenefit ? (
          <Alert variant="success">
            Atendimento coberto pelo benefício. Nenhuma cobrança será registrada.
          </Alert>
        ) : canHandlePayment ? (
          <>
            <Alert variant="info">
              O estoque configurado será descontado. Se o pagamento estiver como
              recebido, a receita entra no caixa agora.
            </Alert>

            <FormField label="Valor recebido" htmlFor="c-amount">
              <Input
                id="c-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                required
              />
            </FormField>

            <FormField label="Forma de pagamento" htmlFor="c-method">
              <Select
                id="c-method"
                value={method}
                onChange={(event) => setMethod(event.target.value)}
                disabled={!markPaid}
              >
                {Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </FormField>

            <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-200">
              <input
                type="checkbox"
                checked={markPaid}
                onChange={(event) => setMarkPaid(event.target.checked)}
                className="size-4 rounded border-ink-600 bg-ink-900 accent-brass-500"
              />
              Pagamento recebido agora
            </label>

            {!markPaid ? (
              <p className="text-xs text-ink-400">
                O atendimento será concluído e o valor ficará em{" "}
                <strong className="text-cream-100">a receber</strong> no financeiro.
              </p>
            ) : null}
          </>
        ) : (
          <Alert variant="info">
            O atendimento será concluído e o valor de{" "}
            {formatCents(appointment.priceCents)} ficará em{" "}
            <strong>a receber</strong>. A confirmação do pagamento é feita no
            financeiro pela recepção ou pelo proprietário.
          </Alert>
        )}
      </form>
    </Modal>
  );
}

function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
}

/** "2026-12-10" + "14:00" no fuso America/Bahia (UTC-3 fixo) → ISO UTC. */
function localWallClockToIso(date: string, time: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const utcMs = Date.UTC(y!, m! - 1, d!, hh! + 3, mm!, 0, 0);
  return new Date(utcMs).toISOString();
}

function shiftReference(view: AgendaView, reference: string, delta: number): string {
  if (view === "day") return addDays(reference, delta);
  if (view === "week") return addDays(reference, delta * 7);
  return shiftMonth(reference, delta);
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const base = new Date(Date.UTC(y!, m! - 1, d!));
  base.setUTCDate(base.getUTCDate() + days);
  return `${base.getUTCFullYear()}-${String(base.getUTCMonth() + 1).padStart(2, "0")}-${String(base.getUTCDate()).padStart(2, "0")}`;
}

function shiftMonth(date: string, delta: number): string {
  const [y, m] = date.split("-").map(Number);
  const total = y! * 12 + (m! - 1) + delta;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

function toLocalDateString(value: string | Date, timezone: string): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(typeof value === "string" ? new Date(value) : value);
}
