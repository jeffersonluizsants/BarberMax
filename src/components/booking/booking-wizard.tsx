"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Clock,
  Loader2,
  Scissors,
  User,
} from "lucide-react";
import type { PublicService } from "@/server/services/catalog-service";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import {
  formatCents,
  formatDuration,
  formatLongDate,
  formatShortDate,
  weekdayShort,
} from "@/lib/format";
import { cn } from "@/lib/utils";

type Slot = { startsAt: string; endsAt: string; label: string };

type Step = "service" | "professional" | "datetime" | "confirm" | "done";

export function BookingWizard({
  services,
  isAuthenticated,
}: {
  services: PublicService[];
  isAuthenticated: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [step, setStep] = useState<Step>("service");
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [professionalId, setProfessionalId] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [notes, setNotes] = useState("");

  const [dates, setDates] = useState<{ date: string; hasSlots: boolean }[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<{
    code: string;
    startsAt: string;
    serviceName: string;
  } | null>(null);

  const service = useMemo(
    () => services.find((s) => s.id === serviceId) ?? null,
    [services, serviceId],
  );

  const professional = useMemo(
    () => service?.professionals.find((p) => p.id === professionalId) ?? null,
    [service, professionalId],
  );

  // Carrega os dias disponíveis quando serviço/profissional estão definidos.
  useEffect(() => {
    if (!serviceId || !professionalId) return;

    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(
          `/api/v1/availability/dates?serviceId=${serviceId}&professionalId=${professionalId}`,
        );
        if (!response.ok) return;
        const body = (await response.json()) as {
          dates: { date: string; hasSlots: boolean }[];
        };
        if (!cancelled) {
          const available = body.dates.filter((d) => d.hasSlots);
          setDates(available);
          if (available[0]) setDate(available[0].date);
        }
      } catch {
        // Silencioso: o usuário ainda pode tentar novamente.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [serviceId, professionalId]);

  // Carrega slots quando a data muda.
  useEffect(() => {
    if (!serviceId || !professionalId || !date) return;

    let cancelled = false;
    setLoadingSlots(true);

    (async () => {
      try {
        const response = await fetch(
          `/api/v1/availability?serviceId=${serviceId}&professionalId=${professionalId}&date=${date}`,
        );
        const body = (await response.json()) as { slots?: Slot[] };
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

  async function handleConfirm() {
    if (!service || !professional || !slot) return;

    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/v1/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceId: service.id,
          professionalId: professional.id,
          startsAt: slot.startsAt,
          notes: notes.trim() || null,
        }),
      });

      const body = (await response.json()) as {
        appointment?: { code: string; startsAt: string; serviceName: string };
        error?: { message: string; code: string };
      };

      if (!response.ok) {
        setError(
          body.error?.code === "SLOT_UNAVAILABLE"
            ? "Este horário acabou de ser ocupado por outra pessoa. Escolha outro."
            : (body.error?.message ?? "Não foi possível concluir o agendamento."),
        );
        // Recarrega os slots para refletir a mudança.
        if (date && serviceId && professionalId) {
          const refreshed = await fetch(
            `/api/v1/availability?serviceId=${serviceId}&professionalId=${professionalId}&date=${date}`,
          );
          const data = (await refreshed.json()) as { slots?: Slot[] };
          setSlots(data.slots ?? []);
        }
        return;
      }

      if (body.appointment) {
        setConfirmed(body.appointment);
        setStep("done");
        startTransition(() => router.refresh());
      }
    } catch {
      setError("Falha de conexão. Verifique sua internet e tente novamente.");
    } finally {
      setSubmitting(false);
    }
  }

  // ─── Etapas ────────────────────────────────────────────────────────────────

  if (step === "done" && confirmed) {
    return (
      <div className="rounded-[var(--radius-card)] border border-[var(--color-status-confirmed)]/30 bg-[var(--color-status-confirmed)]/5 p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-[var(--color-status-confirmed)]/15">
            <Check className="size-5 text-[var(--color-status-confirmed)]" aria-hidden />
          </span>
          <div>
            <h2 className="font-display text-xl text-cream-50">
              Agendamento confirmado
            </h2>
            <p className="text-sm text-ink-300">
              Código <span className="font-mono text-brass-300">{confirmed.code}</span>
            </p>
          </div>
        </div>

        <dl className="mt-6 space-y-2 text-sm">
          <div className="flex justify-between gap-4 border-b border-ink-700 py-2">
            <dt className="text-ink-400">Serviço</dt>
            <dd className="text-cream-100">{confirmed.serviceName}</dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-ink-700 py-2">
            <dt className="text-ink-400">Quando</dt>
            <dd className="text-cream-100">{formatShortDate(confirmed.startsAt.slice(0, 10))}</dd>
          </div>
          <div className="flex justify-between gap-4 py-2">
            <dt className="text-ink-400">Valor</dt>
            <dd className="text-cream-100">
              {service ? formatCents(service.priceCents) : "—"}
            </dd>
          </div>
        </dl>

        <div className="mt-6 flex flex-wrap gap-3">
          <Button onClick={() => router.push("/minha-conta")} variant="primary">
            Ver meus agendamentos
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setStep("service");
              setServiceId(null);
              setProfessionalId(null);
              setSlot(null);
              setConfirmed(null);
              setNotes("");
            }}
          >
            Agendar outro
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Indicador de progresso */}
      <ol className="flex items-center gap-1.5 text-xs" aria-label="Etapas">
        {(
          [
            ["service", "Serviço"],
            ["professional", "Profissional"],
            ["datetime", "Data e hora"],
            ["confirm", "Confirmar"],
          ] as [Step, string][]
        ).map(([key, label], index) => {
          const order = ["service", "professional", "datetime", "confirm"];
          const current = order.indexOf(step) < 0 ? 3 : order.indexOf(step);
          const isDone = index < current;
          const isCurrent = index === current;

          return (
            <li key={key} className="flex items-center gap-1.5">
              <span
                className={cn(
                  "grid size-5 place-items-center rounded-full text-[0.625rem] font-semibold",
                  isDone && "bg-brass-500 text-ink-950",
                  isCurrent && "border border-brass-500 text-brass-300",
                  !isDone && !isCurrent && "border border-ink-600 text-ink-500",
                )}
              >
                {isDone ? <Check className="size-3" aria-hidden /> : index + 1}
              </span>
              <span className={cn(isCurrent ? "text-cream-100" : "text-ink-400")}>
                {label}
              </span>
              {index < 3 ? (
                <ChevronRight className="size-3 text-ink-600" aria-hidden />
              ) : null}
            </li>
          );
        })}
      </ol>

      {error ? <Alert variant="error">{error}</Alert> : null}

      {/* PASSO 1 — Serviço */}
      {step === "service" ? (
        <div className="space-y-2">
          {services.length === 0 ? (
            <Alert variant="info">
              Nenhum serviço disponível no momento. Tente novamente mais tarde.
            </Alert>
          ) : (
            services.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setServiceId(item.id);
                  setProfessionalId(
                    item.professionals.length === 1
                      ? (item.professionals[0]?.id ?? null)
                      : null,
                  );
                  setStep(
                    item.professionals.length === 1 ? "datetime" : "professional",
                  );
                  setSlot(null);
                }}
                className="flex w-full items-center justify-between gap-4 rounded-lg border border-ink-700 bg-ink-900 p-4 text-left transition hover:border-brass-500/50 hover:bg-ink-800"
              >
                <div className="min-w-0">
                  <p className="font-medium text-cream-50">{item.name}</p>
                  {item.description ? (
                    <p className="mt-0.5 line-clamp-2 text-xs text-ink-400">
                      {item.description}
                    </p>
                  ) : null}
                  <p className="mt-1.5 flex items-center gap-1 text-xs text-ink-300">
                    <Clock className="size-3" aria-hidden />
                    {formatDuration(item.durationMin)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-display text-lg text-brass-300">
                    {formatCents(item.priceCents)}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      ) : null}

      {/* PASSO 2 — Profissional */}
      {step === "professional" && service ? (
        <div className="space-y-2">
          {service.professionals.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setProfessionalId(item.id);
                setStep("datetime");
                setSlot(null);
              }}
              className="flex w-full items-center gap-3 rounded-lg border border-ink-700 bg-ink-900 p-4 text-left transition hover:border-brass-500/50 hover:bg-ink-800"
            >
              <span
                className="grid size-9 shrink-0 place-items-center rounded-full"
                style={{ backgroundColor: `${item.color}22`, color: item.color }}
              >
                <User className="size-4" aria-hidden />
              </span>
              <span className="font-medium text-cream-50">{item.displayName}</span>
            </button>
          ))}
        </div>
      ) : null}

      {/* PASSO 3 — Data e hora */}
      {step === "datetime" && service && professional ? (
        <div className="space-y-5">
          <div className="rounded-lg border border-ink-700 bg-ink-900 p-4">
            <p className="text-sm text-cream-100">{service.name}</p>
            <p className="mt-0.5 text-xs text-ink-400">
              com {professional.displayName} · {formatDuration(service.durationMin)} ·{" "}
              {formatCents(service.priceCents)}
            </p>
          </div>

          {dates.length === 0 ? (
            <Alert variant="info">
              Sem horários disponíveis nos próximos dias para este serviço.
            </Alert>
          ) : (
            <>
              <div>
                <p className="mb-2 text-xs uppercase tracking-[0.14em] text-ink-400">
                  Escolha o dia
                </p>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {dates.slice(0, 14).map((item) => {
                    const active = item.date === date;
                    return (
                      <button
                        key={item.date}
                        type="button"
                        onClick={() => {
                          setDate(item.date);
                          setSlot(null);
                        }}
                        className={cn(
                          "flex min-w-16 shrink-0 flex-col items-center rounded-lg border px-3 py-2.5 transition",
                          active
                            ? "border-brass-500 bg-brass-500/10"
                            : "border-ink-700 bg-ink-900 hover:border-ink-500",
                        )}
                      >
                        <span
                          className={cn(
                            "text-[0.625rem] font-medium tracking-wide",
                            active ? "text-brass-300" : "text-ink-400",
                          )}
                        >
                          {weekdayShort(item.date)}
                        </span>
                        <span
                          className={cn(
                            "mt-0.5 text-sm font-semibold",
                            active ? "text-cream-50" : "text-ink-200",
                          )}
                        >
                          {item.date.slice(8, 10)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs uppercase tracking-[0.14em] text-ink-400">
                  Horários
                </p>

                {loadingSlots ? (
                  <div className="flex items-center gap-2 py-6 text-sm text-ink-400">
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Carregando horários…
                  </div>
                ) : slots.length === 0 ? (
                  <Alert variant="info">
                    Nenhum horário livre neste dia. Escolha outra data.
                  </Alert>
                ) : (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                    {slots.map((item) => (
                      <button
                        key={item.startsAt}
                        type="button"
                        onClick={() => {
                          setSlot(item);
                          setStep("confirm");
                        }}
                        className={cn(
                          "rounded-md border py-2.5 text-sm font-medium transition",
                          slot?.startsAt === item.startsAt
                            ? "border-brass-500 bg-brass-500 text-ink-950"
                            : "border-ink-700 bg-ink-900 text-cream-100 hover:border-brass-500/60 hover:bg-ink-800",
                        )}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {date ? (
                <p className="text-xs text-ink-400">
                  {formatLongDate(date)} · {slots.length} horário(s) livre(s)
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* PASSO 4 — Confirmação */}
      {step === "confirm" && service && professional && slot ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-ink-700 bg-ink-900 p-5">
            <h3 className="font-display text-lg text-cream-50">Confirme os dados</h3>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-ink-400">Serviço</dt>
                <dd className="text-right text-cream-100">{service.name}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-ink-400">Profissional</dt>
                <dd className="text-right text-cream-100">{professional.displayName}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-ink-400">Data</dt>
                <dd className="text-right text-cream-100">
                  {formatLongDate(slot.startsAt.slice(0, 10))}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-ink-400">Horário</dt>
                <dd className="text-right text-cream-100">{slot.label}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-ink-400">Duração</dt>
                <dd className="text-right text-cream-100">
                  {formatDuration(service.durationMin)}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-ink-700 pt-2">
                <dt className="text-ink-300">Valor</dt>
                <dd className="text-right font-display text-lg text-brass-300">
                  {formatCents(service.priceCents)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="notes" className="text-sm font-medium text-ink-100">
              Observação (opcional)
            </label>
            <textarea
              id="notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={500}
              rows={2}
              placeholder="Ex.: prefiro máquina 2 nas laterais"
              className="w-full rounded-md border border-ink-600 bg-ink-900 px-3 py-2 text-sm text-cream-100 placeholder:text-ink-400 focus-visible:border-brass-500 focus-visible:outline-none"
            />
          </div>

          {!isAuthenticated ? (
            <Alert variant="info">
              Você precisa entrar para concluir. Seus dados escolhidos serão mantidos.
            </Alert>
          ) : null}

          <div className="flex flex-wrap gap-3">
            <Button
              onClick={handleConfirm}
              disabled={submitting || !isAuthenticated}
              size="lg"
            >
              {submitting ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden />
                  Agendando…
                </>
              ) : (
                <>
                  Confirmar agendamento
                  <Check aria-hidden />
                </>
              )}
            </Button>

            {!isAuthenticated ? (
              <Button
                variant="secondary"
                size="lg"
                onClick={() => {
                  const params = new URLSearchParams({
                    next: `/agendar?serviceId=${service.id}&professionalId=${professional.id}&startsAt=${slot.startsAt}`,
                  });
                  router.push(`/login?${params.toString()}`);
                }}
              >
                Entrar e continuar
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Navegação de volta */}
      {step !== "service" ? (
        <button
          type="button"
          onClick={() => {
            if (step === "professional") setStep("service");
            else if (step === "datetime")
              setStep(service && service.professionals.length > 1 ? "professional" : "service");
            else if (step === "confirm") setStep("datetime");
          }}
          className="flex items-center gap-1.5 text-sm text-ink-300 transition hover:text-cream-50"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Voltar
        </button>
      ) : null}

      {step !== "confirm" && step !== "done" ? (
        <p className="flex items-center gap-1.5 pt-2 text-xs text-ink-500">
          <Scissors className="size-3" aria-hidden />
          Duração já inclui o tempo de preparação e organização.
        </p>
      ) : null}
    </div>
  );
}
