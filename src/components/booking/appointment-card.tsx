"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarX2, Loader2 } from "lucide-react";
import type { AppointmentSummary } from "@/server/services/appointment-service";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/card";
import { formatCents, formatDuration, formatShortDate, formatTimeRange } from "@/lib/format";

/**
 * Ações do cliente sobre um agendamento: cancelar ou reagendar.
 * Reagendar navega para o fluxo de agendamento com o serviço pré-selecionado.
 */
export function AppointmentActions({
  appointment,
  timezone,
}: {
  appointment: AppointmentSummary;
  timezone: string;
}) {
  const router = useRouter();
  const [canceling, setCanceling] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCancel() {
    setCanceling(true);
    setError(null);

    try {
      const response = await fetch(`/api/v1/appointments/${appointment.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Cancelado pelo cliente" }),
      });

      if (!response.ok) {
        const body = (await response.json()) as { error?: { message: string } };
        setError(body.error?.message ?? "Não foi possível cancelar.");
        return;
      }

      router.refresh();
    } catch {
      setError("Falha de conexão. Tente novamente.");
    } finally {
      setCanceling(false);
    }
  }

  return (
    <div className="mt-4 space-y-2">
      {error ? <Alert variant="error">{error}</Alert> : null}

      <div className="flex flex-wrap gap-2">
        {appointment.canReschedule ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => router.push("/agendar")}
          >
            Reagendar
          </Button>
        ) : null}

        {appointment.canCancel ? (
          confirming ? (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="danger" onClick={handleCancel} disabled={canceling}>
                {canceling ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Confirmar cancelamento
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                Voltar
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
              <CalendarX2 aria-hidden />
              Cancelar
            </Button>
          )
        ) : null}
      </div>

      {!appointment.canCancel && !appointment.canReschedule ? (
        <p className="text-xs text-ink-500">
          Alterações neste agendamento devem ser feitas diretamente com a barbearia.
        </p>
      ) : null}
    </div>
  );
}

export function AppointmentCard({
  appointment,
  timezone,
}: {
  appointment: AppointmentSummary;
  timezone: string;
}) {
  return (
    <article className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-ink-400">
            {formatShortDate(appointment.serviceDate)}
          </p>
          <h3 className="mt-0.5 font-display text-lg text-cream-50">
            {appointment.serviceName}
          </h3>
          <p className="mt-1 text-sm text-ink-300">
            {formatTimeRange(appointment.startsAt, appointment.endsAt, timezone)}
            {" · "}
            {formatDuration(appointment.durationMin)}
            {" · "}
            {formatCents(appointment.priceCents)}
          </p>
          <p className="mt-1 text-xs text-ink-400">
            com {appointment.professionalName}
          </p>
        </div>

        <div className="flex flex-col items-end gap-2">
          <StatusBadge status={appointment.status} />
          <span className="font-mono text-xs text-ink-500">{appointment.code}</span>
        </div>
      </div>

      {appointment.notes ? (
        <p className="mt-3 rounded-md bg-ink-800 px-3 py-2 text-xs text-ink-300">
          {appointment.notes}
        </p>
      ) : null}
    </article>
  );
}
