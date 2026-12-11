import { ForgotPasswordForm } from "@/components/forms/forgot-password-form";

export const metadata = { title: "Recuperar senha" };

export default function ForgotPasswordPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-5 py-12">
      <div className="w-full max-w-sm">
        <div className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-6 shadow-2xl shadow-black/40 sm:p-7">
          <h1 className="font-display text-2xl text-cream-50">Recuperar senha</h1>
          <p className="mt-1.5 text-sm text-ink-300">
            Informe o e-mail cadastrado para receber o link de redefinição.
          </p>

          <div className="mt-6">
            <ForgotPasswordForm />
          </div>
        </div>
      </div>
    </main>
  );
}
