import Link from "next/link";

export const metadata = { title: "Política de privacidade" };

/**
 * Política de privacidade — base para a LGPD.
 * Texto preliminar; deve ser revisado juridicamente antes da publicação.
 */
export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-14">
      <Link href="/" className="text-sm text-brass-400 underline-offset-4 hover:underline">
        ← Voltar
      </Link>

      <h1 className="mt-6 font-display text-3xl text-cream-50">
        Política de privacidade
      </h1>
      <p className="mt-2 text-sm text-ink-400">
        Versão preliminar, em conformidade com a LGPD (Lei 13.709/2018).
      </p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-ink-300">
        <section>
          <h2 className="font-display text-lg text-cream-50">Dados coletados</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Nome, e-mail e telefone para identificação e contato.</li>
            <li>Histórico de agendamentos e atendimentos realizados.</li>
            <li>Data e hora de acesso, endereço IP e navegador (segurança).</li>
          </ul>
        </section>

        <section>
          <h2 className="font-display text-lg text-cream-50">Finalidade</h2>
          <p className="mt-2">
            Executar o agendamento solicitado, manter o histórico de atendimento,
            enviar comunicações sobre o serviço e cumprir obrigações legais e
            fiscais.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-cream-50">Base legal</h2>
          <p className="mt-2">
            Execução de contrato (art. 7º, V), cumprimento de obrigação legal
            (art. 7º, II) e consentimento (art. 7º, I) para comunicações.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-cream-50">Compartilhamento</h2>
          <p className="mt-2">
            Não vendemos dados. Compartilhamos apenas com provedores de
            infraestrutura necessários à operação, sob contrato e com finalidade
            limitada.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-cream-50">Retenção e exclusão</h2>
          <p className="mt-2">
            Dados de atendimento são mantidos pelo prazo legal aplicável. Ao
            solicitar exclusão, os dados pessoais são anonimizados, preservando
            registros financeiros exigidos por lei.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg text-cream-50">Seus direitos</h2>
          <p className="mt-2">
            Você pode solicitar confirmação de tratamento, acesso, correção,
            portabilidade, anonimização ou exclusão dos seus dados, além de revogar
            consentimentos.
          </p>
        </section>
      </div>
    </main>
  );
}
