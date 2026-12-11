import Link from "next/link";
import { redirect } from "next/navigation";
import { Scissors } from "lucide-react";
import { getAuthContext } from "@/server/auth/session";
import { defaultHomeFor, type Role } from "@/domain/permissions";
import { RegisterForm } from "@/components/forms/register-form";

export const metadata = { title: "Criar conta" };

export default async function RegisterPage() {
  const context = await getAuthContext();
  if (context) redirect(defaultHomeFor(context.user.roles as Role[]));

  return (
    <main className="relative grid min-h-dvh place-items-center px-5 py-12">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_at_top,rgba(193,154,78,0.14),transparent_70%)]"
      />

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
          <h1 className="font-display text-2xl text-cream-50">Criar sua conta</h1>
          <p className="mt-1.5 text-sm text-ink-300">
            Leva menos de um minuto.
          </p>

          <div className="mt-6">
            <RegisterForm />
          </div>
        </div>
      </div>
    </main>
  );
}
