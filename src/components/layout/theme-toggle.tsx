"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Alternador de tema claro/escuro.
 *
 * A preferência fica em `localStorage` e é aplicada por um script inline no
 * `<head>` (antes da pintura), evitando "flash" de tema errado. Este componente
 * apenas lê o estado atual, alterna a classe `light` no `<html>` e persiste.
 *
 * Sem preferência salva, o padrão é escuro (identidade visual original).
 */

export const THEME_STORAGE_KEY = "barbermax-theme";

type Theme = "dark" | "light";

function currentTheme(): Theme {
  return document.documentElement.classList.contains("light") ? "light" : "dark";
}

export function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>("dark");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setTheme(currentTheme());
  }, []);

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    const root = document.documentElement;

    root.classList.toggle("light", next === "light");
    root.classList.toggle("dark", next === "dark");
    root.style.colorScheme = next;

    setTheme(next);

    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Armazenamento indisponível (modo privado): tema vale só nesta sessão.
    }
  }

  const label =
    theme === "dark" ? "Ativar modo claro" : "Ativar modo escuro";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-full border border-ink-700 bg-ink-900 text-ink-300 transition hover:border-brass-500/50 hover:text-brass-300",
        className,
      )}
    >
      {mounted && theme === "light" ? (
        <Moon className="size-4" aria-hidden />
      ) : (
        <Sun className="size-4" aria-hidden />
      )}
    </button>
  );
}
