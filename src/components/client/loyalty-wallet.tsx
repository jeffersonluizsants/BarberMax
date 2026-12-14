"use client";

import { useState } from "react";
import { Gift, Loader2, Sparkles, TrendingDown, TrendingUp } from "lucide-react";
import type { WalletView } from "@/server/services/loyalty-service";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { formatCents } from "@/lib/format";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<string, string> = {
  EARN: "Pontos recebidos",
  REDEEM: "Resgate",
  REVERSAL: "Estorno",
  ADJUST: "Ajuste",
  EXPIRE: "Expiração",
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Aguardando retirada",
  DELIVERED: "Entregue",
  CANCELED: "Cancelado",
};

export function LoyaltyWallet({ initial }: { initial: WalletView }) {
  const [wallet, setWallet] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmReward, setConfirmReward] = useState<
    WalletView["rewards"][number] | null
  >(null);

  async function refresh() {
    const response = await fetch("/api/v1/loyalty/me");
    if (!response.ok) return;
    const body = (await response.json()) as { wallet: WalletView };
    setWallet(body.wallet);
  }

  async function redeem(rewardId: string) {
    setBusy(rewardId);
    setFeedback(null);
    setError(null);
    try {
      const response = await fetch("/api/v1/loyalty/me/redemptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rewardId }),
      });
      const body = (await response.json()) as {
        message?: string;
        error?: { message: string };
      };

      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível resgatar.");
        return;
      }

      setFeedback(body.message ?? "Resgate solicitado.");
      setConfirmReward(null);
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  async function cancelRedemption(id: string) {
    if (!window.confirm("Cancelar este resgate? Os pontos voltam para sua carteira.")) {
      return;
    }

    setBusy(id);
    setFeedback(null);
    setError(null);
    try {
      const response = await fetch(`/api/v1/loyalty/me/redemptions/${id}/cancel`, {
        method: "POST",
      });
      const body = (await response.json()) as {
        message?: string;
        error?: { message: string };
      };

      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível cancelar.");
        return;
      }

      setFeedback(body.message ?? "Resgate cancelado.");
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  const nextReward = wallet.nextReward;
  const progressPercent = nextReward
    ? Math.min(100, Math.round((wallet.balance / nextReward.costPoints) * 100))
    : 100;

  return (
    <div className="space-y-8">
      {feedback ? <Alert variant="success">{feedback}</Alert> : null}
      {error ? <Alert variant="error">{error}</Alert> : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Saldo atual" value={wallet.balance} highlight />
        <StatCard label="Total acumulado" value={wallet.earned} />
        <StatCard label="Total utilizado" value={wallet.redeemed} />
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="label-eyebrow">Próxima recompensa</p>
            <p className="mt-1 text-lg text-cream-50">
              {nextReward ? nextReward.name : "Todas as recompensas liberadas"}
            </p>
            <p className="mt-0.5 text-sm text-ink-400">
              {nextReward
                ? nextReward.missing > 0
                  ? `Faltam apenas ${nextReward.missing} ponto(s) para conquistar!`
                  : "Você já pode resgatar esta recompensa."
                : "Use seus pontos no catálogo abaixo."}
            </p>
          </div>
          <span className="font-mono text-sm text-brass-300">
            {nextReward
              ? `${Math.min(wallet.balance, nextReward.costPoints)}/${nextReward.costPoints}`
              : `${wallet.balance} pts`}
          </span>
        </div>

        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-ink-800">
          <div
            className="h-full rounded-full bg-brass-500 transition-all"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </Card>

      {/* Catálogo */}
      <section>
        <h2 className="flex items-center gap-2 font-display text-xl text-cream-50">
          <Gift className="size-5 text-brass-400" aria-hidden />
          Recompensas disponíveis
        </h2>

        {wallet.rewards.length === 0 ? (
          <p className="mt-3 text-sm text-ink-400">
            Nenhuma recompensa cadastrada no momento.
          </p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {wallet.rewards.map((reward) => {
              const affordable = wallet.balance >= reward.costPoints;
              return (
                <Card key={reward.id} className="flex flex-col p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-cream-100">
                        {reward.name}
                      </p>
                      {reward.description ? (
                        <p className="mt-1 text-xs text-ink-400">
                          {reward.description}
                        </p>
                      ) : null}
                    </div>
                    <span className="shrink-0 rounded-full border border-brass-500/40 px-2.5 py-0.5 font-mono text-xs text-brass-300">
                      {reward.costPoints} pts
                    </span>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2">
                    {reward.valueCents ? (
                      <span className="text-xs text-ink-400">
                        Valor: {formatCents(reward.valueCents)}
                      </span>
                    ) : (
                      <span className="text-xs text-ink-500">
                        {reward.redemptionCount} resgate(s)
                      </span>
                    )}

                    <Button
                      size="sm"
                      disabled={!affordable || busy === reward.id}
                      onClick={() => setConfirmReward(reward)}
                    >
                      {busy === reward.id ? (
                        <Loader2 className="animate-spin" aria-hidden />
                      ) : null}
                      {affordable ? "Resgatar" : "Pontos insuficientes"}
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Resgates */}
      <section>
        <h2 className="font-display text-xl text-cream-50">Meus resgates</h2>

        {wallet.redemptions.length === 0 ? (
          <p className="mt-3 text-sm text-ink-400">Nenhum resgate solicitado.</p>
        ) : (
          <ul className="mt-3 divide-y divide-ink-800 rounded-[var(--radius-card)] border border-ink-700 bg-ink-900">
            {wallet.redemptions.map((redemption) => (
              <li
                key={redemption.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm text-cream-100">
                    {redemption.rewardName}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-ink-400">
                    {redemption.code} · {redemption.pointsCost} pts ·{" "}
                    {new Date(redemption.requestedAt).toLocaleDateString("pt-BR")}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[0.6875rem]",
                      redemption.status === "PENDING" &&
                        "bg-brass-500/15 text-brass-300",
                      redemption.status === "DELIVERED" &&
                        "bg-[var(--color-status-confirmed)]/15 text-[var(--color-status-confirmed)]",
                      redemption.status === "CANCELED" &&
                        "bg-ink-800 text-ink-400",
                    )}
                  >
                    {STATUS_LABEL[redemption.status] ?? redemption.status}
                  </span>

                  {redemption.status === "PENDING" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy === redemption.id}
                      onClick={() => void cancelRedemption(redemption.id)}
                    >
                      Cancelar
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Extrato */}
      <section>
        <h2 className="flex items-center gap-2 font-display text-xl text-cream-50">
          <Sparkles className="size-5 text-brass-400" aria-hidden />
          Histórico de pontos
        </h2>

        {wallet.transactions.length === 0 ? (
          <p className="mt-3 text-sm text-ink-400">
            Seus pontos aparecerão aqui após atendimentos pagos.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-ink-800 rounded-[var(--radius-card)] border border-ink-700 bg-ink-900">
            {wallet.transactions.map((transaction) => (
              <li
                key={transaction.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-full",
                      transaction.points >= 0
                        ? "bg-[var(--color-status-confirmed)]/10 text-[var(--color-status-confirmed)]"
                        : "bg-[var(--color-status-canceled)]/10 text-[var(--color-status-canceled)]",
                    )}
                  >
                    {transaction.points >= 0 ? (
                      <TrendingUp className="size-4" aria-hidden />
                    ) : (
                      <TrendingDown className="size-4" aria-hidden />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm text-cream-100">
                      {transaction.description ??
                        KIND_LABEL[transaction.kind] ??
                        transaction.kind}
                    </p>
                    <p className="text-xs text-ink-400">
                      {new Date(transaction.createdAt).toLocaleDateString("pt-BR")}
                      {transaction.actorName ? ` · ${transaction.actorName}` : ""}
                    </p>
                  </div>
                </div>

                <span
                  className={cn(
                    "font-mono text-sm",
                    transaction.points >= 0
                      ? "text-[var(--color-status-confirmed)]"
                      : "text-[var(--color-status-canceled)]",
                  )}
                >
                  {transaction.points > 0 ? "+" : ""}
                  {transaction.points}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {confirmReward ? (
        <Modal
          open
          onOpenChange={() => setConfirmReward(null)}
          title="Confirmar resgate"
          description={`${confirmReward.name} · ${confirmReward.costPoints} pontos`}
          size="sm"
          footer={
            <>
              <Button
                variant="ghost"
                onClick={() => setConfirmReward(null)}
                disabled={busy === confirmReward.id}
              >
                Voltar
              </Button>
              <Button
                onClick={() => void redeem(confirmReward.id)}
                disabled={busy === confirmReward.id}
              >
                {busy === confirmReward.id ? (
                  <Loader2 className="animate-spin" aria-hidden />
                ) : null}
                Confirmar resgate
              </Button>
            </>
          }
        >
          <p className="text-sm text-ink-300">
            Os pontos serão debitados agora. Apresente o código gerado na
            barbearia para retirar a recompensa.
          </p>
          <p className="mt-3 text-sm text-ink-400">
            Saldo após o resgate:{" "}
            <strong className="text-cream-100">
              {wallet.balance - confirmReward.costPoints} ponto(s)
            </strong>
          </p>
        </Modal>
      ) : null}
    </div>
  );
}

function StatCard({
  label,
  value,
  highlight,
}: {
  label: string;
  value: number;
  highlight?: boolean;
}) {
  return (
    <Card className={cn("p-4", highlight && "border-brass-500/40 bg-brass-500/5")}>
      <p className="text-xs uppercase tracking-wide text-ink-500">{label}</p>
      <p
        className={cn(
          "mt-1 font-display text-2xl",
          highlight ? "text-brass-300" : "text-cream-50",
        )}
      >
        {value}
        <span className="ml-1 text-sm text-ink-400">pts</span>
      </p>
    </Card>
  );
}
