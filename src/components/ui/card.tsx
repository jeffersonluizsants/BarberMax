import * as React from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("rounded-[var(--radius-card)] border border-ink-700 bg-ink-900", className)}
      {...props}
    />
  );
}

export function Alert({
  variant = "info",
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & { variant?: "info" | "error" | "success" }) {
  const styles = {
    info: "border-ink-600 bg-ink-800 text-ink-200",
    error:
      "border-[var(--color-status-canceled)]/40 bg-[var(--color-status-canceled)]/10 text-[var(--color-status-canceled)]",
    success:
      "border-[var(--color-status-confirmed)]/40 bg-[var(--color-status-confirmed)]/10 text-[var(--color-status-confirmed)]",
  }[variant];

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={cn("rounded-md border px-3.5 py-3 text-sm", styles, className)}
      {...props}
    >
      {children}
    </div>
  );
}
