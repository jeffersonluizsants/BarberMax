import { describe, it, expect } from "vitest";
import { aggregateConsumption } from "@/domain/stock";

/**
 * Agregação de consumo de um atendimento.
 *
 * O caso que importa: dois itens do mesmo serviço, ou dois serviços que
 * consomem o mesmo produto, precisam somar — não sobrescrever. Um erro aqui
 * desconta menos estoque do que deveria e o saldo nunca fecha.
 */

type Rule = {
  productId: string;
  quantity: number;
  productName: string;
  unit: "UN" | "ML" | "G" | "L" | "KG";
  costCents: number;
};

function rulesMap(entries: Record<string, Rule[]>): Map<string, Rule[]> {
  return new Map(Object.entries(entries));
}

describe("aggregateConsumption", () => {
  it("soma produtos iguais de serviços diferentes", () => {
    const totals = aggregateConsumption(
      [
        { serviceId: "s1", quantity: 1 },
        { serviceId: "s2", quantity: 1 },
      ],
      rulesMap({
        s1: [
          { productId: "p1", quantity: 2, productName: "Lâmina", unit: "UN", costCents: 100 },
        ],
        s2: [
          { productId: "p1", quantity: 1, productName: "Lâmina", unit: "UN", costCents: 100 },
        ],
      }),
    );

    expect(totals.get("p1")?.quantity).toBe(3);
  });

  it("multiplica pela quantidade do item", () => {
    const totals = aggregateConsumption(
      [{ serviceId: "s1", quantity: 2 }],
      rulesMap({
        s1: [
          { productId: "p1", quantity: 5, productName: "Pomada", unit: "ML", costCents: 10 },
        ],
      }),
    );

    expect(totals.get("p1")?.quantity).toBe(10);
  });

  it("ignora itens sem serviço associado", () => {
    const totals = aggregateConsumption(
      [{ serviceId: null, quantity: 1 }],
      rulesMap({
        s1: [
          { productId: "p1", quantity: 1, productName: "X", unit: "UN", costCents: 1 },
        ],
      }),
    );

    expect(totals.size).toBe(0);
  });

  it("ignora serviço sem regra de consumo", () => {
    const totals = aggregateConsumption([{ serviceId: "s9", quantity: 1 }], rulesMap({}));
    expect(totals.size).toBe(0);
  });

  it("mantém produtos distintos separados", () => {
    const totals = aggregateConsumption(
      [{ serviceId: "s1", quantity: 1 }],
      rulesMap({
        s1: [
          { productId: "p1", quantity: 1, productName: "Lâmina", unit: "UN", costCents: 100 },
          { productId: "p2", quantity: 5, productName: "Gel", unit: "ML", costCents: 2 },
        ],
      }),
    );

    expect(totals.size).toBe(2);
    expect(totals.get("p1")?.quantity).toBe(1);
    expect(totals.get("p2")?.quantity).toBe(5);
  });

  it("preserva quantidade fracionária", () => {
    const totals = aggregateConsumption(
      [{ serviceId: "s1", quantity: 1 }],
      rulesMap({
        s1: [
          { productId: "p1", quantity: 2.5, productName: "Óleo", unit: "ML", costCents: 3 },
        ],
      }),
    );

    expect(totals.get("p1")?.quantity).toBe(2.5);
  });
});
