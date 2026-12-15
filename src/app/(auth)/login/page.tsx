import Link from "next/link";
import { redirect } from "next/navigation";
import { Scissors } from "lucide-react";
import { getAuthContext } from "@/server/auth/session";
import { defaultHomeFor, type Role } from "@/domain/permissions";
import { LoginForm } from "@/components/forms/login-form";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export const metadata = { title: "Entrar" };

export default async function LoginPage() {
  const context = await getAuthContext();

  // Já autenticado não precisa ver o formulário.
  if (context) {
    redirect(defaultHomeFor(context.user.roles as Role[]));
  }

  return (
    <main className="relative grid min-h-dvh place-items-center px-5 py-12">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_at_top,rgba(193,154,78,0.14),transparent_70%)]"
      />
      <div className="absolute right-4 top-4 z-10">
        <ThemeToggle />
      </div>

      <div className="relative w-full max-w-sm">
        <Link href="/" className="mb-8 flex items-center justify-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-full border border-brass-500/40 bg-ink-900">
            <Scissors className="size-4 text-brass-400" aria-hidden />
          </span>
          <span className="font-display text-lg text-cream-50">
            Barber<span className="text-brass-400">Max</span>
          </span>
        </Link>

        <div className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-6 shadow-2xl shadow-black/40 sm:p-7">
          <h1 className="font-display text-2xl text-cream-50">Bem-vindo de volta</h1>
          <p className="mt-1.5 text-sm text-ink-300">
            Entre para ver seus agendamentos.
          </p>

          <div className="mt-6">
            <LoginForm />
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-ink-500">
          <Link href="/" className="hover:text-ink-300">
            ← Voltar para o início
          </Link>
        </p>
      </div>
    </main>
  );
}
