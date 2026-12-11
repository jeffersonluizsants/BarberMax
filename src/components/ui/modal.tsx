"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Modal acessível baseado no Radix Dialog.
 * Fecha com Esc, prende o foco e devolve o foco ao gatilho.
 */
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "sm" | "md" | "lg";
}) {
  const width = {
    sm: "max-w-sm",
    md: "max-w-lg",
    lg: "max-w-2xl",
  }[size];

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm data-[state=open]:animate-in" />
        <Dialog.Content
          className={cn(
            "fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2",
            "max-h-[85dvh] overflow-y-auto rounded-xl border border-ink-600 bg-ink-900",
            "shadow-2xl shadow-black/60 focus:outline-none",
            width,
          )}
          // Sem descrição, o Radix exige this explicitamente para não avisar
          // sobre conteúdo não descrito para leitores de tela.
          {...(description ? {} : { "aria-describedby": undefined })}
        >
          <div className="flex items-start justify-between gap-4 border-b border-ink-800 px-5 py-4">
            <div>
              <Dialog.Title className="font-display text-lg text-cream-50">
                {title}
              </Dialog.Title>
              {description ? (
                <Dialog.Description className="mt-0.5 text-sm text-ink-400">
                  {description}
                </Dialog.Description>
              ) : null}
            </div>

            <Dialog.Close
              className="grid size-8 shrink-0 place-items-center rounded-md text-ink-400 transition hover:bg-ink-800 hover:text-cream-50"
              aria-label="Fechar"
            >
              <X className="size-4" aria-hidden />
            </Dialog.Close>
          </div>

          <div className="px-5 py-4">{children}</div>

          {footer ? (
            <div className="flex flex-wrap justify-end gap-2 border-t border-ink-800 px-5 py-3.5">
              {footer}
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
