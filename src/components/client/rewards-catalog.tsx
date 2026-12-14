"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import type { WalletView } from "@/server/services/loyalty-service";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/card";
import { formatCents } from "@/lib/format";

/** Catálogo focado em resgates (usado em /minha-conta/recompensas). */
export function RewardsCatalog({ initial }: { initial: WalletView }) {
  const [wallet, setWallet] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function redeem(rewardId: string, name: string) {
    if (!window.confirm(`Resgatar "${name}" por ${wallet.rewards.find((r) => r.id === rewardId)?.costPoints} pontos?`)) {
      return;
    }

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

      const refreshed = await fetch("/api/v1/loyalty/me");
      if (refreshed.ok) {
        const data = (await refreshed.json()) as { wallet: WalletView };
        setWallet(data.wallet);
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {feedback ? <Alert variant="success">{feedback}</Alert> : null}
      {error ? <Alert variant="error">{error}</Alert> : null}

      <Card className="p-4">
        <p className="text-sm text-ink-300">
          Seu saldo:{" "}
          <strong className="font-mono text-lg text-brass-300">
            {wallet.balance} pts
          </strong>
        </p>
      </Card>

      {wallet.rewards.length === 0 ? (
        <p className="text-sm text-ink-400">Nenhuma recompensa disponível.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {wallet.rewards.map((reward) => {
            const affordable = wallet.balance >= reward.costPoints;
            return (
              <Card key={reward.id} className="flex flex-col p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-cream-100">{reward.name}</p>
                    {reward.description ? (
                      <p className="mt-1 text-xs text-ink-400">{reward.description}</p>
                    ) : null}
                  </div>
                  <span className="shrink-0 rounded-full border border-brass-500/40 px-2.5 py-0.5 font-mono text-xs text-brass-300">
                    {reward.costPoints} pts
                  </span>
                </div>

                <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                  <span className="text-xs text-ink-500">
                    {reward.valueCents ? formatCents(reward.valueCents) : ""}
                  </span>
                  <Button
                    size="sm"
                    disabled={!affordable || busy === reward.id}
                    onClick={() => void redeem(reward.id, reward.name)}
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

      {wallet.redemptions.length > 0 ? (
        <section>
          <h2 className="font-display text-lg text-cream-50">Resgates recentes</h2>
          <ul className="mt-2 divide-y divide-ink-800 rounded-[var(--radius-card)] border border-ink-700 bg-ink-900">
            {wallet.redemptions.map((redemption) => (
              <li
                key={redemption.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
              >
                <span className="min-w-0 truncate text-cream-100">
                  {redemption.rewardName}
                </span>
                <span className="font-mono text-xs text-ink-400">
                  {redemption.code} · {redemption.status === "PENDING" ? "pendente" : redemption.status === "DELIVERED" ? "entregue" : "cancelado"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
