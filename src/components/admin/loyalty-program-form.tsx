"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import type { LoyaltyProgramView } from "@/server/services/loyalty-service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Switch } from "@/components/ui/select";
import { FormField } from "@/components/ui/field";
import { Alert, Card } from "@/components/ui/card";

export function LoyaltyProgramForm({
  program,
  services,
}: {
  program: LoyaltyProgramView;
  services: { id: string; name: string }[];
}) {
  const [isActive, setIsActive] = useState(program.isActive);
  const [pointsPerService, setPointsPerService] = useState(
    String(program.pointsPerService),
  );
  const [productPoints, setProductPoints] = useState(
    String(program.productPointsPerTenReais),
  );
  const [subscriptionPoints, setSubscriptionPoints] = useState(
    String(program.subscriptionServicePoints),
  );
  const [stampGoal, setStampGoal] = useState(String(program.stampGoal));
  const [stampRewardLabel, setStampRewardLabel] = useState(
    program.stampRewardLabel,
  );
  const [stampRewardServiceId, setStampRewardServiceId] = useState(
    program.stampRewardServiceId ?? "",
  );

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    setError(null);
    setFieldErrors({});

    try {
      const response = await fetch("/api/v1/admin/loyalty/program", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isActive,
          pointsPerService: Number(pointsPerService),
          productPointsPerTenReais: Number(productPoints),
          subscriptionServicePoints: Number(subscriptionPoints),
          stampGoal: Number(stampGoal),
          stampRewardLabel: stampRewardLabel.trim(),
          stampRewardServiceId: stampRewardServiceId || null,
        }),
      });

      const body = (await response.json()) as {
        message?: string;
        error?: { message: string; fieldErrors?: Record<string, string[]> };
      };

      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível salvar.");
        if (body.error?.fieldErrors) setFieldErrors(body.error.fieldErrors);
        return;
      }

      setFeedback(body.message ?? "Regras atualizadas.");
    } catch {
      setError("Falha de conexão.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      {feedback ? <Alert variant="success">{feedback}</Alert> : null}
      {error ? <Alert variant="error">{error}</Alert> : null}

      <Card className="space-y-4 p-5">
        <Switch
          id="loyalty-active"
          checked={isActive}
          onChange={setIsActive}
          label="Programa ativo"
          description="Desligado, nenhum ponto ou selo é concedido."
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Pontos por serviço"
            htmlFor="loyalty-points-service"
            error={fieldErrors.pointsPerService?.[0]}
            hint="Vale para serviços sem pontuação específica."
          >
            <Input
              id="loyalty-points-service"
              type="number"
              min={0}
              value={pointsPerService}
              onChange={(event) => setPointsPerService(event.target.value)}
            />
          </FormField>

          <FormField
            label="Pontos por R$ 10 em produtos"
            htmlFor="loyalty-points-product"
            error={fieldErrors.productPointsPerTenReais?.[0]}
            hint="Aplicado a pedidos pagos da loja."
          >
            <Input
              id="loyalty-points-product"
              type="number"
              min={0}
              value={productPoints}
              onChange={(event) => setProductPoints(event.target.value)}
            />
          </FormField>

          <FormField
            label="Pontos por serviço de assinatura"
            htmlFor="loyalty-points-subscription"
            error={fieldErrors.subscriptionServicePoints?.[0]}
            hint="Padrão 0 para evitar recompensa duplicada."
          >
            <Input
              id="loyalty-points-subscription"
              type="number"
              min={0}
              value={subscriptionPoints}
              onChange={(event) => setSubscriptionPoints(event.target.value)}
            />
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Meta do cartão (serviços)"
            htmlFor="loyalty-stamp-goal"
            error={fieldErrors.stampGoal?.[0]}
            hint="10 = dez serviços pagos geram um benefício."
          >
            <Input
              id="loyalty-stamp-goal"
              type="number"
              min={1}
              max={100}
              value={stampGoal}
              onChange={(event) => setStampGoal(event.target.value)}
            />
          </FormField>

          <FormField
            label="Nome do benefício"
            htmlFor="loyalty-stamp-label"
            error={fieldErrors.stampRewardLabel?.[0]}
          >
            <Input
              id="loyalty-stamp-label"
              value={stampRewardLabel}
              onChange={(event) => setStampRewardLabel(event.target.value)}
            />
          </FormField>
        </div>

        <FormField
          label="Serviço do benefício (opcional)"
          htmlFor="loyalty-stamp-service"
          error={fieldErrors.stampRewardServiceId?.[0]}
          hint="Ajuda o profissional a identificar o que está sendo liberado."
        >
          <Select
            id="loyalty-stamp-service"
            value={stampRewardServiceId}
            onChange={(event) => setStampRewardServiceId(event.target.value)}
          >
            <option value="">Não vincular a um serviço</option>
            {services.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name}
              </option>
            ))}
          </Select>
        </FormField>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Salvar regras
        </Button>
      </div>
    </form>
  );
}
