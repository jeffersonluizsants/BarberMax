import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/forms/reset-password-form";

export const metadata = { title: "Redefinir senha" };

export default function ResetPasswordPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-5 py-12">
      <div className="w-full max-w-sm">
        <div className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-6 shadow-2xl shadow-black/40 sm:p-7">
          <h1 className="font-display text-2xl text-cream-50">Nova senha</h1>
          <p className="mt-1.5 text-sm text-ink-300">
            Defina uma nova senha para sua conta.
          </p>

          <div className="mt-6">
            <Suspense fallback={<p className="text-sm text-ink-400">Carregando…</p>}>
              <ResetPasswordForm />
            </Suspense>
          </div>
        </div>
      </div>
    </main>
  );
}
