import Link from "next/link";

export const metadata = { title: "Termos de uso" };

/**
 * Página de termos. Conteúdo mínimo da Etapa 2 — será revisado com apoio
 * jurídico antes da publicação (LGPD exige política de privacidade específica).
 */
export default function TermsPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-14">
      <Link href="/" className="text-sm text-brass-400 underline-offset-4 hover:underline">
        ← Voltar
      </Link>

      <h1 className="mt-6 font-display text-3xl text-cream-50">Termos de uso</h1>
      <p className="mt-2 text-sm text-ink-400">
        Versão preliminar. Este documento será finalizado antes da publicação.
      </p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-ink-300">
        <section>
          <h2 className="font-display text-lg text-cream-50">1. Objeto</h2>
          <p className="mt-2">
            O BarberMax é uma plataforma de agendamento e gestão de serviços de
            barbearia. O uso implica concordância com estes termos.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-cream-50">2. Conta do usuário</h2>
          <p className="mt-2">
            O usuário é responsável pela veracidade dos dados informados e pela
            guarda de suas credenciais. Contas são pessoais e intransferíveis.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-cream-50">3. Agendamentos</h2>
          <p className="mt-2">
            Cancelamentos e reagendamentos seguem as regras e prazos informados no
            momento da confirmação. A barbearia pode remarcar atendimentos em casos
            de força maior, com aviso prévio.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-cream-50">4. Dados pessoais</h2>
          <p className="mt-2">
            O tratamento de dados segue a Lei 13.709/2018 (LGPD). Consulte a
            política de privacidade para detalhes sobre finalidade, base legal e
            direitos do titular.
          </p>
        </section>
      </div>
    </main>
  );
}
