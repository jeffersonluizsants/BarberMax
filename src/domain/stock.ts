/**
 * Regras puras de estoque.
 *
 * Ficam no domínio porque não dependem de banco nem de HTTP: são cálculo.
 * O serviço de servidor orquestra (lê, grava, audita) e usa estas funções.
 */

export type StockUnitLike = "UN" | "ML" | "G" | "L" | "KG";

export type ConsumptionRule = {
  productId: string;
  quantity: number;
  productName: string;
  unit: StockUnitLike;
  costCents: number;
};

export type ConsumptionItem = {
  serviceId: string | null;
  quantity: number;
};

export type ConsumptionTotal = {
  productName: string;
  unit: StockUnitLike;
  quantity: number;
  unitCostCents: number;
};

/**
 * Soma o consumo de um atendimento.
 *
 * Regra crítica: se dois itens (ou dois serviços) usam o mesmo produto, as
 * quantidades SOMAM. Sobrescrever faria o sistema descontar menos do que
 * deveria e o saldo nunca fecharia.
 */
export function aggregateConsumption(
  items: ConsumptionItem[],
  rulesByService: Map<string, ConsumptionRule[]>,
): Map<string, ConsumptionTotal> {
  const totals = new Map<string, ConsumptionTotal>();

  for (const item of items) {
    if (!item.serviceId) continue;

    const rules = rulesByService.get(item.serviceId) ?? [];
    const times = item.quantity > 0 ? item.quantity : 1;

    for (const rule of rules) {
      const amount = rule.quantity * times;
      const existing = totals.get(rule.productId);

      if (existing) {
        existing.quantity += amount;
      } else {
        totals.set(rule.productId, {
          productName: rule.productName,
          unit: rule.unit,
          quantity: amount,
          unitCostCents: rule.costCents,
        });
      }
    }
  }

  return totals;
}

/** Arredonda quantidade para 3 casas (precisão de ml/g). */
export function roundQuantity(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Direção do movimento: +1 entrada, -1 saída, 0 sem efeito.
 * Ajuste é tratado à parte, porque depende do saldo atual.
 */
export function movementDirection(type: string): 1 | -1 | 0 {
  switch (type) {
    case "PURCHASE_IN":
    case "RETURN":
      return 1;
    case "SERVICE_OUT":
    case "SALE_OUT":
    case "LOSS":
      return -1;
    default:
      return 0;
  }
}

/**
 * Delta assinado de um movimento.
 * Em ADJUSTMENT, `quantity` é a contagem absoluta do inventário.
 */
export function signedDelta(
  type: string,
  quantity: number,
  currentStock: number,
): number {
  const direction = movementDirection(type);
  if (direction === 0) {
    return type === "ADJUSTMENT" ? roundQuantity(quantity - currentStock) : 0;
  }
  return roundQuantity(direction * quantity);
}

/** O produto está abaixo (ou no) estoque mínimo? */
export function isLowStock(
  currentStock: number,
  minStock: number,
  trackStock: boolean,
): boolean {
  return trackStock && currentStock <= minStock;
}

/** Valor monetário do saldo (custo × quantidade), em centavos. */
export function stockValueCents(
  currentStock: number,
  costCents: number,
): number {
  return Math.round(currentStock * costCents);
}
