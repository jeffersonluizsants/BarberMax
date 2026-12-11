import * as React from "react";
import { cn } from "@/lib/utils";

export function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      className={cn(
        "flex h-10 w-full rounded-md border border-ink-600 bg-ink-900 px-3 py-2 text-sm text-cream-100",
        "placeholder:text-ink-400",
        "transition-colors hover:border-ink-500",
        "focus-visible:border-brass-500 focus-visible:outline-none",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "aria-[invalid=true]:border-[var(--color-status-canceled)]",
        className,
      )}
      {...props}
    />
  );
}
