"use client";

import { Check, Gift, Star } from "lucide-react";
import type { WalletView } from "@/server/services/loyalty-service";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const STATUS_LABEL: Record<string, string> = {
  AVAILABLE: "Disponível",
  USED: "Utilizado",
  CANCELED: "Cancelado",
};

/** Cartão visual de serviços: meta configurável (padrão 10). */
export function StampCard({ wallet }: { wallet: WalletView }) {
  const goal = Math.max(1, wallet.stampGoal);
  const slots = Array.from({ length: goal }, (_, index) => index < wallet.stampsInCycle);
  const available = wallet.stampRewards.filter((r) => r.status === "AVAILABLE");

  return (
    <div className="space-y-8">
      <Card className="overflow-hidden">
        <div className="border-b border-ink-800 bg-gradient-to-br from-brass-500/15 to-transparent px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="label-eyebrow">Meu cartão fidelidade</p>
              <p className="mt-1 font-display text-xl text-cream-50">
                {available.length > 0
                  ? "Benefício liberado!"
                  : `${wallet.stampsInCycle} de ${goal} serviços`}
              </p>
            </div>
            <span className="grid size-11 place-items-center rounded-full border border-brass-500/40 bg-ink-950/50">
              <Gift className="size-5 text-brass-400" aria-hidden />
            </span>
          </div>
        </div>

        <div className="p-5">
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
            {slots.map((filled, index) => (
              <div
                key={index}
                className={cn(
                  "grid aspect-square place-items-center rounded-full border text-xs",
                  filled
                    ? "border-brass-500 bg-brass-500 text-ink-950"
                    : "border-dashed border-ink-600 bg-ink-950/40 text-ink-500",
                )}
                aria-label={
                  filled
                    ? `Serviço ${index + 1} concluído`
                    : `Serviço ${index + 1} pendente`
                }
              >
                {filled ? (
                  <Check className="size-4" aria-hidden />
                ) : (
                  <Star className="size-3.5" aria-hidden />
                )}
              </div>
            ))}
          </div>

          <p className="mt-4 text-sm text-ink-300">
            {available.length > 0
              ? `Você tem ${available.length} benefício(s) disponível(is). Apresente na barbearia para utilizar.`
              : `Faltam ${goal - wallet.stampsInCycle} serviço(s) pago(s) para conquistar ${wallet.program.stampRewardLabel.toLowerCase()}.`}
          </p>

          <p className="mt-1 text-xs text-ink-500">
            Somente atendimentos concluídos e pagos preenchem um espaço.
            Cancelamentos e faltas não contam.
          </p>
        </div>
      </Card>

      <section>
        <h2 className="font-display text-xl text-cream-50">Benefícios do cartão</h2>

        {wallet.stampRewards.length === 0 ? (
          <p className="mt-3 text-sm text-ink-400">
            Complete {goal} serviços para liberar seu primeiro benefício.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-ink-800 rounded-[var(--radius-card)] border border-ink-700 bg-ink-900">
            {wallet.stampRewards.map((reward) => (
              <li
                key={reward.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <p className="text-sm text-cream-100">
                    {reward.label} · ciclo {reward.cycleNumber}
                  </p>
                  <p className="text-xs text-ink-400">
                    Emitido em{" "}
                    {new Date(reward.issuedAt).toLocaleDateString("pt-BR")}
                    {reward.usedAt
                      ? ` · usado em ${new Date(reward.usedAt).toLocaleDateString("pt-BR")}`
                      : ""}
                  </p>
                </div>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[0.6875rem]",
                    reward.status === "AVAILABLE" &&
                      "bg-brass-500/15 text-brass-300",
                    reward.status === "USED" &&
                      "bg-[var(--color-status-confirmed)]/15 text-[var(--color-status-confirmed)]",
                    reward.status === "CANCELED" && "bg-ink-800 text-ink-400",
                  )}
                >
                  {STATUS_LABEL[reward.status] ?? reward.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
