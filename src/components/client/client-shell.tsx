import Link from "next/link";
import { Scissors } from "lucide-react";
import { LogoutButton } from "@/components/layout/logout-button";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/minha-conta", label: "Início", key: "home" },
  { href: "/minha-conta/fidelidade", label: "Fidelidade", key: "loyalty" },
  { href: "/minha-conta/cartao", label: "Meu cartão", key: "stamp" },
  { href: "/minha-conta/recompensas", label: "Recompensas", key: "rewards" },
  { href: "/minha-conta/loja", label: "Loja", key: "store" },
  { href: "/minha-conta/pedidos", label: "Pedidos", key: "orders" },
  { href: "/minha-conta/plano", label: "Meu plano", key: "plan" },
];

/** Shell compartilhado das páginas do cliente. */
export function ClientShell({
  name,
  email,
  active,
  children,
}: {
  name: string;
  email: string;
  active: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-3xl px-5 py-8 sm:py-10">
      <header className="flex items-start justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-full border border-brass-500/40 bg-ink-900">
            <Scissors className="size-4 text-brass-400" aria-hidden />
          </span>
          <span className="font-display text-lg text-cream-50">
            Barber<span className="text-brass-400">Max</span>
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LogoutButton />
        </div>
      </header>

      <div className="mt-6 border-b border-ink-700">
        <nav className="-mb-px flex gap-1 overflow-x-auto">
          {TABS.map((tab) => (
            <Link
              key={tab.key}
              href={tab.href}
              className={cn(
                "whitespace-nowrap border-b-2 px-3 py-2 text-sm transition",
                active === tab.key
                  ? "border-brass-500 text-cream-50"
                  : "border-transparent text-ink-300 hover:text-cream-100",
              )}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
      </div>

      <section className="mt-6">
        <p className="label-eyebrow">Minha conta</p>
        <h1 className="mt-1.5 font-display text-2xl text-cream-50 sm:text-3xl">
          {name.split(" ")[0]}
        </h1>
        <p className="mt-1 text-sm text-ink-400">{email}</p>
      </section>

      <div className="mt-7">{children}</div>
    </main>
  );
}
