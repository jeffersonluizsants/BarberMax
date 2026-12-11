"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, UserX, X } from "lucide-react";
import type { AppointmentSummary } from "@/server/services/appointment-service";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/card";
import { formatCents, formatDuration, formatTimeRange } from "@/lib/format";

const ACTIONS: Record<
  string,
  { target: string; label: string; variant: "primary" | "secondary" | "ghost" | "danger" }[]
> = {
  PENDING: [
    { target: "CONFIRMED", label: "Confirmar", variant: "primary" },
    { target: "CANCELED", label: "Cancelar", variant: "ghost" },
  ],
  CONFIRMED: [
    { target: "IN_PROGRESS", label: "Cliente chegou", variant: "primary" },
    { target: "NO_SHOW", label: "Não compareceu", variant: "ghost" },
    { target: "CANCELED", label: "Cancelar", variant: "ghost" },
  ],
  IN_PROGRESS: [{ target: "COMPLETED", label: "Concluir", variant: "primary" }],
};

export function AgendaCard({
  appointment,
  timezone,
}: {
  appointment: AppointmentSummary;
  timezone: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const actions = ACTIONS[appointment.status] ?? [];

  async function handleTransition(target: string) {
    setPending(target);
    setError(null);

    try {
      const response = await fetch(
        `/api/v1/admin/appointments/${appointment.id}/transition`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ target }),
        },
      );

      if (!response.ok) {
        const body = (await response.json()) as { error?: { message: string } };
        setError(body.error?.message ?? "Não foi possível atualizar.");
        return;
      }

      router.refresh();
    } catch {
      setError("Falha de conexão.");
    } finally {
      setPending(null);
    }
  }

  return (
    <article className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex gap-3">
          <div className="shrink-0 text-right">
            <p className="font-display text-lg leading-none text-cream-50">
              {formatTimeRange(appointment.startsAt, appointment.endsAt, timezone).split("–")[0]}
            </p>
            <p className="mt-1 text-[0.6875rem] text-ink-500">
              {formatDuration(appointment.durationMin)}
            </p>
          </div>

          <div className="min-w-0 border-l border-ink-700 pl-3">
            <p className="font-medium text-cream-50">{appointment.customerName}</p>
            <p className="text-xs text-ink-400">{appointment.customerPhone}</p>
            <p className="mt-1 text-sm text-ink-200">{appointment.serviceName}</p>
            <p className="mt-0.5 text-xs text-ink-400">
              {formatCents(appointment.priceCents)} · {appointment.professionalName}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1.5">
          <StatusBadge status={appointment.status} />
          <span className="font-mono text-[0.625rem] text-ink-500">
            {appointment.code}
          </span>
        </div>
      </div>

      {appointment.notes ? (
        <p className="mt-3 rounded-md bg-ink-800 px-3 py-2 text-xs text-ink-300">
          {appointment.notes}
        </p>
      ) : null}

      {error ? (
        <div className="mt-3">
          <Alert variant="error">{error}</Alert>
        </div>
      ) : null}

      {actions.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {actions.map((action) => (
            <Button
              key={action.target}
              size="sm"
              variant={action.variant}
              disabled={pending !== null}
              onClick={() => handleTransition(action.target)}
            >
              {pending === action.target ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : action.target === "COMPLETED" ? (
                <Check aria-hidden />
              ) : action.target === "NO_SHOW" ? (
                <UserX aria-hidden />
              ) : action.target === "CANCELED" ? (
                <X aria-hidden />
              ) : null}
              {action.label}
            </Button>
          ))}
        </div>
      ) : null}
    </article>
  );
}
