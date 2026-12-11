import * as React from "react";
import { cn } from "@/lib/utils";

export function Badge({
  className,
  tone = "neutral",
  ...props
}: React.ComponentProps<"span"> & {
  tone?: "neutral" | "brass" | "success" | "warning" | "danger" | "info";
}) {
  const tones = {
    neutral: "border-ink-600 bg-ink-800 text-ink-200",
    brass: "border-brass-500/40 bg-brass-500/10 text-brass-300",
    success:
      "border-[var(--color-status-confirmed)]/40 bg-[var(--color-status-confirmed)]/10 text-[var(--color-status-confirmed)]",
    warning:
      "border-[var(--color-status-pending)]/40 bg-[var(--color-status-pending)]/10 text-[var(--color-status-pending)]",
    danger:
      "border-[var(--color-status-canceled)]/40 bg-[var(--color-status-canceled)]/10 text-[var(--color-status-canceled)]",
    info: "border-[var(--color-status-progress)]/40 bg-[var(--color-status-progress)]/10 text-[var(--color-status-progress)]",
  }[tone];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5",
        "text-[0.6875rem] font-medium uppercase tracking-wide",
        tones,
        className,
      )}
      {...props}
    />
  );
}

/** Rótulo e cor por status de agendamento. */
export const APPOINTMENT_STATUS: Record<
  string,
  { label: string; tone: "neutral" | "brass" | "success" | "warning" | "danger" | "info" }
> = {
  PENDING: { label: "Aguardando", tone: "warning" },
  CONFIRMED: { label: "Confirmado", tone: "success" },
  IN_PROGRESS: { label: "Em atendimento", tone: "info" },
  COMPLETED: { label: "Concluído", tone: "neutral" },
  CANCELED: { label: "Cancelado", tone: "danger" },
  NO_SHOW: { label: "Não compareceu", tone: "danger" },
  RESCHEDULED: { label: "Reagendado", tone: "neutral" },
};

export function StatusBadge({ status }: { status: string }) {
  const meta = APPOINTMENT_STATUS[status] ?? {
    label: status,
    tone: "neutral" as const,
  };
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}
