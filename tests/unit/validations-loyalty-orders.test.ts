import { describe, it, expect } from "vitest";
import {
  loyaltyProgramSchema,
  loyaltyRewardSchema,
  redemptionRequestSchema,
} from "@/lib/validations/loyalty";
import { storeOrderSchema, orderPaymentActionSchema } from "@/lib/validations/orders";
import {
  subscriptionPlanSchema,
  subscriptionRequestSchema,
} from "@/lib/validations/subscriptions";

describe("validações — fidelidade", () => {
  it("aplica padrões do programa", () => {
    const parsed = loyaltyProgramSchema.parse({
      pointsPerService: 10,
      productPointsPerTenReais: 1,
      stampGoal: 10,
      stampRewardLabel: "Corte grátis",
    });

    expect(parsed.isActive).toBe(true);
    expect(parsed.subscriptionServicePoints).toBe(0);
  });

  it("recusa meta zero ou acima de 100", () => {
    const base = {
      pointsPerService: 10,
      productPointsPerTenReais: 1,
      stampRewardLabel: "Corte",
    };

    expect(loyaltyProgramSchema.safeParse({ ...base, stampGoal: 0 }).success).toBe(false);
    expect(loyaltyProgramSchema.safeParse({ ...base, stampGoal: 101 }).success).toBe(false);
    expect(loyaltyProgramSchema.safeParse({ ...base, stampGoal: 10 }).success).toBe(true);
  });

  it("recompensa precisa custar ao menos 1 ponto", () => {
    const base = { name: "Café", costPoints: 1 };
    expect(loyaltyRewardSchema.safeParse(base).success).toBe(true);
    expect(loyaltyRewardSchema.safeParse({ ...base, costPoints: 0 }).success).toBe(false);
  });

  it("resgate exige UUID de recompensa", () => {
    expect(redemptionRequestSchema.safeParse({ rewardId: "abc" }).success).toBe(false);
    expect(
      redemptionRequestSchema.safeParse({
        rewardId: "00000000-0000-4000-8000-000000000000",
      }).success,
    ).toBe(true);
  });
});

describe("validações — pedidos da loja", () => {
  it("exige ao menos um item com quantidade positiva", () => {
    expect(storeOrderSchema.safeParse({ items: [] }).success).toBe(false);
    expect(
      storeOrderSchema.safeParse({
        items: [
          {
            productId: "00000000-0000-4000-8000-000000000000",
            quantity: 0,
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("aceita pedido com retirada como padrão", () => {
    const parsed = storeOrderSchema.parse({
      items: [
        { productId: "00000000-0000-4000-8000-000000000000", quantity: 2 },
      ],
    });
    expect(parsed.fulfillment).toBe("PICKUP");
  });

  it("estorno exige ação válida", () => {
    expect(orderPaymentActionSchema.safeParse({ action: "cancel" }).success).toBe(false);
    expect(orderPaymentActionSchema.safeParse({ action: "pay", method: "PIX" }).success).toBe(true);
  });
});

describe("validações — assinaturas", () => {
  it("plano exige preço e serviços inclusos positivos", () => {
    const base = { name: "Essencial", priceCents: 7990, includedServices: 4 };
    expect(subscriptionPlanSchema.safeParse(base).success).toBe(true);
    expect(
      subscriptionPlanSchema.safeParse({ ...base, includedServices: 0 }).success,
    ).toBe(false);
    expect(subscriptionPlanSchema.safeParse({ ...base, priceCents: 0 }).success).toBe(false);
  });

  it("solicitação exige plano válido", () => {
    expect(subscriptionRequestSchema.safeParse({ planId: "x" }).success).toBe(false);
    expect(
      subscriptionRequestSchema.safeParse({
        planId: "00000000-0000-4000-8000-000000000000",
      }).success,
    ).toBe(true);
  });
});
