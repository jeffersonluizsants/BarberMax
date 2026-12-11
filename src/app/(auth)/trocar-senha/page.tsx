import { requirePageAuth } from "@/server/auth/guards";
import { ChangePasswordForm } from "@/components/forms/change-password-form";
import { LogoutButton } from "@/components/layout/logout-button";

export const metadata = { title: "Alterar senha" };

export default async function ChangePasswordPage() {
  // Permite acesso mesmo quando a troca de senha está pendente — senão
  // criaríamos um loop de redirecionamento.
  const context = await requirePageAuth({ allowPendingPasswordChange: true });

  return (
    <main className="grid min-h-dvh place-items-center px-5 py-12">
      <div className="w-full max-w-sm">
        <div className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-6 shadow-2xl shadow-black/40 sm:p-7">
          <h1 className="font-display text-2xl text-cream-50">Alterar senha</h1>
          <p className="mt-1.5 text-sm text-ink-300">{context.user.email}</p>

          <div className="mt-6">
            <ChangePasswordForm forced={context.user.mustChangePassword} />
          </div>
        </div>

        <div className="mt-6 flex justify-center">
          <LogoutButton />
        </div>
      </div>
    </main>
  );
}
