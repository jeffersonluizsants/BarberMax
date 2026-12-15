import "server-only";

import { prisma } from "@/server/db/client";
import { AppError, errors } from "@/lib/errors";
import { writeAuditLog } from "@/server/audit/log";
import { getBusinessSettings } from "./availability-service";
import type { StockMovementType, StockUnit, PaymentMethod } from "@/generated/prisma/client";
import type {
  MovementInput,
  ProductCreateInput,
  ProductUpdateInput,
} from "@/lib/validations/stock";
import {
  aggregateConsumption as aggregateConsumptionPure,
  isLowStock as isLowStockPure,
  signedDelta as signedDeltaPure,
  stockValueCents as stockValueCentsPure,
  type ConsumptionRule,
} from "@/domain/stock";

/**
 * Estoque — ledger append-only.
 *
 * Princípio: `stock_movements` é a VERDADE. `products.currentStock` é um cache
 * mantido na mesma transação do movimento, para leitura rápida.
 *
 * Nunca há UPDATE de quantidade nem DELETE de movimento. Correção = movimento
 * compensatório (ADJUSTMENT), com motivo obrigatório.
 *
 * Toda escrita que mexe em saldo usa `updateMany` condicional
 * (`currentStock >= quantidade`) para impedir saldo negativo de forma atômica,
 * mesmo com duas requisições simultâneas. O CHECK do banco é a última defesa.
 */

export type ProductRow = {
  id: string;
  sku: string;
  name: string;
  category: string | null;
  unit: StockUnit;
  currentStock: number;
  minStock: number;
  costCents: number;
  salePriceCents: number | null;
  supplier: string | null;
  isActive: boolean;
  trackStock: boolean;
  isVisibleInStore: boolean;
  storeDescription: string | null;
  subscriptionDiscountEligible: boolean;
  isLowStock: boolean;
  stockValueCents: number;
  createdAt: string;
  updatedAt: string;
};

export type MovementRow = {
  id: string;
  productId: string;
  productName: string;
  unit: StockUnit;
  type: StockMovementType;
  quantityDelta: number;
  unitCostCents: number | null;
  reason: string | null;
  appointmentCode: string | null;
  actorName: string | null;
  createdAt: string;
};

function toNumber(value: unknown): number {
  // Prisma Decimal → number. Quantidades têm no máximo 3 casas.
  return Number(value);
}

function toProductRow(row: {
  id: string;
  sku: string;
  name: string;
  category: string | null;
  unit: StockUnit;
  currentStock: unknown;
  minStock: unknown;
  costCents: number;
  salePriceCents: number | null;
  supplier: string | null;
  isActive: boolean;
  trackStock: boolean;
  isVisibleInStore: boolean;
  storeDescription: string | null;
  subscriptionDiscountEligible: boolean;
  createdAt: Date;
  updatedAt: Date;
}): ProductRow {
  const currentStock = toNumber(row.currentStock);
  const minStock = toNumber(row.minStock);

  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    category: row.category,
    unit: row.unit,
    currentStock,
    minStock,
    costCents: row.costCents,
    salePriceCents: row.salePriceCents,
    supplier: row.supplier,
    isVisibleInStore: row.isVisibleInStore,
    storeDescription: row.storeDescription,
    subscriptionDiscountEligible: row.subscriptionDiscountEligible,
    isActive: row.isActive,
    trackStock: row.trackStock,
    isLowStock:
      row.isActive &&
      isLowStockPure(currentStock, minStock, row.trackStock),
    stockValueCents: stockValueCentsPure(currentStock, row.costCents),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Produtos
// ─────────────────────────────────────────────────────────────────────────────

export async function listProducts(params?: {
  query?: string;
  onlyLowStock?: boolean;
}): Promise<ProductRow[]> {
  const query = params?.query?.trim();

  const rows = await prisma.product.findMany({
    where: {
      deletedAt: null,
      ...(query
        ? {
            OR: [
              { name: { contains: query, mode: "insensitive" } },
              { sku: { contains: query, mode: "insensitive" } },
              { category: { contains: query, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      sku: true,
      name: true,
      category: true,
      unit: true,
      currentStock: true,
      minStock: true,
      costCents: true,
      salePriceCents: true,
      supplier: true,
      isVisibleInStore: true,
      storeDescription: true,
      subscriptionDiscountEligible: true,
      isActive: true,
      trackStock: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
  });

  const mapped = rows.map(toProductRow);
  return params?.onlyLowStock ? mapped.filter((p) => p.isLowStock) : mapped;
}

export async function getInventorySummary(): Promise<{
  totalProducts: number;
  lowStockCount: number;
  totalValueCents: number;
  totalUnits: number;
}> {
  const products = await listProducts();
  const tracked = products.filter((p) => p.trackStock && p.isActive);

  return {
    totalProducts: products.filter((p) => p.isActive).length,
    lowStockCount: tracked.filter((p) => p.isLowStock).length,
    totalValueCents: tracked.reduce((sum, p) => sum + p.stockValueCents, 0),
    totalUnits: tracked.reduce((sum, p) => sum + p.currentStock, 0),
  };
}

export async function createProduct(
  input: ProductCreateInput,
  actor: { userId: string; role: string },
): Promise<{ id: string }> {
  const skuTaken = await prisma.product.findUnique({
    where: { sku: input.sku },
    select: { id: true },
  });

  if (skuTaken) {
    throw errors.validation("Já existe um produto com este código.", {
      sku: ["Código já cadastrado."],
    });
  }

  const initial = input.initialQuantity ?? 0;

  const created = await prisma.$transaction(async (tx) => {
    const product = await tx.product.create({
      data: {
        sku: input.sku,
        name: input.name,
        category: input.category ?? null,
        description: input.description ?? null,
        unit: input.unit,
        currentStock: 0, // o saldo nasce do movimento, não do cadastro
        minStock: input.minStock,
        costCents: input.costCents,
        salePriceCents: input.salePriceCents ?? null,
        supplier: input.supplier ?? null,
        imageUrl: input.imageUrl ?? null,
        trackStock: input.trackStock,
        isActive: input.isActive,
        isVisibleInStore: input.isVisibleInStore ?? false,
        storeDescription: input.storeDescription ?? null,
        subscriptionDiscountEligible:
          input.subscriptionDiscountEligible ?? false,
      },
      select: { id: true, name: true },
    });

    // Estoque inicial entra como movimentação rastreável.
    if (initial > 0) {
      await tx.stockMovement.create({
        data: {
          productId: product.id,
          type: "PURCHASE_IN",
          quantityDelta: initial,
          unitCostCents: input.costCents,
          reason: "Estoque inicial",
          createdById: actor.userId,
        },
      });

      if (input.trackStock) {
        await tx.product.update({
          where: { id: product.id },
          data: { currentStock: initial },
        });
      }
    }

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "product.create",
      entity: "product",
      entityId: product.id,
      after: {
        sku: input.sku,
        name: product.name,
        initialQuantity: initial,
        unit: input.unit,
      },
    });

    return product;
  });

  return { id: created.id };
}

export async function updateProduct(
  productId: string,
  input: ProductUpdateInput,
  actor: { userId: string; role: string },
): Promise<void> {
  const current = await prisma.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      sku: true,
      name: true,
      currentStock: true,
      minStock: true,
      costCents: true,
      deletedAt: true,
    },
  });

  if (!current || current.deletedAt) {
    throw errors.notFound("Produto não encontrado.");
  }

  if (input.sku && input.sku !== current.sku) {
    const taken = await prisma.product.findUnique({
      where: { sku: input.sku },
      select: { id: true },
    });
    if (taken) {
      throw errors.validation("Já existe um produto com este código.", {
        sku: ["Código já cadastrado."],
      });
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.product.update({
      where: { id: productId },
      data: {
        ...(input.sku !== undefined ? { sku: input.sku } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.category !== undefined
          ? { category: input.category ?? null }
          : {}),
        ...(input.description !== undefined
          ? { description: input.description ?? null }
          : {}),
        ...(input.unit !== undefined ? { unit: input.unit } : {}),
        ...(input.minStock !== undefined ? { minStock: input.minStock } : {}),
        ...(input.costCents !== undefined ? { costCents: input.costCents } : {}),
        ...(input.salePriceCents !== undefined
          ? { salePriceCents: input.salePriceCents ?? null }
          : {}),
        ...(input.supplier !== undefined
          ? { supplier: input.supplier ?? null }
          : {}),
        ...(input.imageUrl !== undefined
          ? { imageUrl: input.imageUrl ?? null }
          : {}),
        ...(input.trackStock !== undefined
          ? { trackStock: input.trackStock }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.isVisibleInStore !== undefined
          ? { isVisibleInStore: input.isVisibleInStore }
          : {}),
        ...(input.storeDescription !== undefined
          ? { storeDescription: input.storeDescription ?? null }
          : {}),
        ...(input.subscriptionDiscountEligible !== undefined
          ? { subscriptionDiscountEligible: input.subscriptionDiscountEligible }
          : {}),
      },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "product.update",
      entity: "product",
      entityId: productId,
      before: {
        sku: current.sku,
        name: current.name,
        minStock: toNumber(current.minStock),
        costCents: current.costCents,
      },
      after: {
        sku: input.sku ?? current.sku,
        name: input.name ?? current.name,
        minStock: input.minStock ?? toNumber(current.minStock),
        costCents: input.costCents ?? current.costCents,
      },
    });
  });
}

/**
 * Remove o produto.
 *
 * Se houver movimentações, apenas desativa: apagar quebraria a trilha.
 */
export async function deleteProduct(
  productId: string,
  actor: { userId: string; role: string },
): Promise<{ deactivated: boolean }> {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true, name: true, deletedAt: true },
  });

  if (!product || product.deletedAt) {
    throw errors.notFound("Produto não encontrado.");
  }

  const movements = await prisma.stockMovement.count({
    where: { productId },
  });

  await prisma.$transaction(async (tx) => {
    if (movements > 0) {
      await tx.product.update({
        where: { id: productId },
        data: { isActive: false },
      });
    } else {
      await tx.product.update({
        where: { id: productId },
        data: { isActive: false, deletedAt: new Date() },
      });
      await tx.serviceProductConsumption.deleteMany({ where: { productId } });
    }

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "product.delete",
      entity: "product",
      entityId: productId,
      before: { name: product.name, isActive: true },
      after: { isActive: false, deactivated: movements > 0 },
    });
  });

  return { deactivated: movements > 0 };
}

// ─────────────────────────────────────────────────────────────────────────────
// Movimentações
// ─────────────────────────────────────────────────────────────────────────────

/** Converte o tipo em sinal (delegando a regra pura do domínio). */
function signedDelta(
  type: StockMovementType,
  quantity: number,
  currentStock: number,
): number {
  return signedDeltaPure(type, quantity, currentStock);
}

export async function registerMovement(
  input: MovementInput & { salePriceCents?: number | null; method?: PaymentMethod | null },
  actor: { userId: string; role: string },
): Promise<{ movementId: string; newStock: number; incomeCents: number }> {
  const product = await prisma.product.findUnique({
    where: { id: input.productId },
    select: {
      id: true,
      name: true,
      unit: true,
      currentStock: true,
      trackStock: true,
      deletedAt: true,
      salePriceCents: true,
    },
  });

  if (!product || product.deletedAt) {
    throw errors.notFound("Produto não encontrado.");
  }

  const currentStock = toNumber(product.currentStock);
  const delta = signedDelta(input.type, input.quantity, currentStock);

  if (delta === 0) {
    throw errors.validation("O movimento não altera o estoque.", {
      quantity: ["Informe uma quantidade diferente do saldo atual."],
    });
  }

  // Saldo negativo nunca é permitido em saída.
  if (delta < 0 && Math.abs(delta) > currentStock) {
    throw new AppError(
      "STOCK_INSUFFICIENT",
      `Estoque insuficiente de ${product.name}. Disponível: ${currentStock} ${product.unit}.`,
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const movement = await tx.stockMovement.create({
      data: {
        productId: product.id,
        type: input.type,
        quantityDelta: delta,
        unitCostCents: input.unitCostCents ?? null,
        reason: input.reason?.trim() || null,
        createdById: actor.userId,
      },
      select: { id: true },
    });

    // Atualização condicional atômica: só desconta se ainda houver saldo.
    const updated = await tx.product.updateMany({
      where: {
        id: product.id,
        ...(delta < 0 ? { currentStock: { gte: Math.abs(delta) } } : {}),
      },
      data: {
        currentStock:
          delta > 0 ? { increment: delta } : { decrement: Math.abs(delta) },
      },
    });

    if (updated.count === 0) {
      // Outra transação consumiu o saldo entre a leitura e a escrita.
      throw new AppError(
        "STOCK_INSUFFICIENT",
        "O estoque mudou durante a operação. Recarregue e tente novamente.",
      );
    }

    /**
     * Venda de produto gera receita na mesma transação.
     * O valor unitário vem do informado ou do preço de venda cadastrado.
     */
    let incomeCents = 0;
    if (input.type === "SALE_OUT") {
      const unitPrice = input.salePriceCents ?? product.salePriceCents ?? 0;
      incomeCents = Math.round(unitPrice * Math.abs(delta));

      if (incomeCents > 0) {
        const financeService = await import("./finance-service");

        await financeService.createIncomeForProductSale(tx, {
          productName: product.name,
          quantity: Math.abs(delta),
          unitPriceCents: unitPrice,
          amountCents: incomeCents,
          method: input.method ?? "CASH",
          actorUserId: actor.userId,
          timezone: (await getBusinessSettings()).timezone,
        });
      }
    }

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "stock.movement",
      entity: "stock_movement",
      entityId: movement.id,
      after: {
        productId: product.id,
        productName: product.name,
        type: input.type,
        delta,
        reason: input.reason ?? null,
        ...(incomeCents > 0 ? { incomeCents } : {}),
      },
    });

    return { movementId: movement.id, newStock: currentStock + delta, incomeCents };
  });

  return result;
}

export async function listMovements(params: {
  productId?: string;
  type?: StockMovementType;
  from?: string;
  to?: string;
  limit?: number;
}): Promise<MovementRow[]> {
  const rows = await prisma.stockMovement.findMany({
    where: {
      ...(params.productId ? { productId: params.productId } : {}),
      ...(params.type ? { type: params.type } : {}),
      ...(params.from || params.to
        ? {
            createdAt: {
              ...(params.from ? { gte: new Date(`${params.from}T00:00:00-03:00`) } : {}),
              ...(params.to ? { lte: new Date(`${params.to}T23:59:59-03:00`) } : {}),
            },
          }
        : {}),
    },
    select: {
      id: true,
      type: true,
      quantityDelta: true,
      unitCostCents: true,
      reason: true,
      createdAt: true,
      product: { select: { id: true, name: true, unit: true } },
      appointment: { select: { code: true } },
      createdBy: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: params.limit ?? 50,
  });

  return rows.map((row) => ({
    id: row.id,
    productId: row.product.id,
    productName: row.product.name,
    unit: row.product.unit,
    type: row.type,
    quantityDelta: toNumber(row.quantityDelta),
    unitCostCents: row.unitCostCents,
    reason: row.reason,
    appointmentCode: row.appointment?.code ?? null,
    actorName: row.createdBy?.name ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

// ─────────────────────────────────────────────────────────────────────────────
// Baixa automática na conclusão do atendimento
// ─────────────────────────────────────────────────────────────────────────────

export type StockDeduction = {
  productId: string;
  productName: string;
  unit: StockUnit;
  quantity: number;
  unitCostCents: number;
};

/**
 * Calcula o consumo de um atendimento (serviços × quantidades configuradas).
 * Delega para a função pura do domínio (testável sem banco).
 */
export function aggregateConsumption(
  items: { serviceId: string | null; quantity: number }[],
  consumptionByService: Map<
    string,
    { productId: string; quantity: number; productName: string; unit: StockUnit; costCents: number }[]
  >,
) {
  const rules = new Map<string, ConsumptionRule[]>();
  for (const [serviceId, list] of consumptionByService) {
    rules.set(serviceId, list);
  }
  return aggregateConsumptionPure(items, rules);
}

/**
 * Aplica a baixa de estoque de um atendimento concluído.
 * DEVE ser chamada dentro da transação que muda o status para COMPLETED.
 *
 * Idempotência: a transição de status é guardada por `updateMany` com
 * `WHERE status IN (...)`. Só uma execução chega aqui; repetir o clique
 * não desconta duas vezes.
 */
export async function deductStockForAppointment(
  tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
  appointmentId: string,
  actorUserId: string,
): Promise<StockDeduction[]> {
  const appointment = await tx.appointment.findUnique({
    where: { id: appointmentId },
    select: {
      code: true,
      items: { select: { serviceId: true, quantity: true } },
    },
  });

  if (!appointment) return [];

  const serviceIds = appointment.items
    .map((item) => item.serviceId)
    .filter((id): id is string => Boolean(id));

  if (serviceIds.length === 0) return [];

  // Serviços que dão baixa automática.
  const services = await tx.service.findMany({
    where: { id: { in: serviceIds }, autoConsumeStock: true },
    select: {
      id: true,
      consumption: {
        select: {
          productId: true,
          quantity: true,
          product: {
            select: { name: true, unit: true, costCents: true, trackStock: true },
          },
        },
      },
    },
  });

  const consumptionByService = new Map<
    string,
    { productId: string; quantity: number; productName: string; unit: StockUnit; costCents: number }[]
  >();

  for (const service of services) {
    const rules = service.consumption
      .filter((rule) => rule.product.trackStock)
      .map((rule) => ({
        productId: rule.productId,
        quantity: toNumber(rule.quantity),
        productName: rule.product.name,
        unit: rule.product.unit,
        costCents: rule.product.costCents,
      }));

    if (rules.length > 0) consumptionByService.set(service.id, rules);
  }

  const totals = aggregateConsumption(appointment.items, consumptionByService);
  if (totals.size === 0) return [];

  const deductions: StockDeduction[] = [];

  for (const [productId, data] of totals) {
    const updated = await tx.product.updateMany({
      where: { id: productId, currentStock: { gte: data.quantity } },
      data: { currentStock: { decrement: data.quantity } },
    });

    if (updated.count === 0) {
      // Sem saldo suficiente: aborta TUDO (status + baixa) e informa o produto.
      throw new AppError(
        "STOCK_INSUFFICIENT",
        `Estoque insuficiente de ${data.productName} para concluir este atendimento. ` +
          `Ajuste o estoque antes de concluir.`,
      );
    }

    await tx.stockMovement.create({
      data: {
        productId,
        type: "SERVICE_OUT",
        quantityDelta: -data.quantity,
        unitCostCents: data.unitCostCents,
        reason: `Consumo no atendimento ${appointment.code}`,
        appointmentId,
        createdById: actorUserId,
      },
    });

    deductions.push({
      productId,
      productName: data.productName,
      unit: data.unit,
      quantity: data.quantity,
      unitCostCents: data.unitCostCents,
    });
  }

  return deductions;
}

// ─────────────────────────────────────────────────────────────────────────────
// Relatórios e reconciliação
// ─────────────────────────────────────────────────────────────────────────────

export type ProductUsage = {
  productId: string;
  productName: string;
  unit: StockUnit;
  totalQuantity: number;
  totalCostCents: number;
};

export async function getMostUsedProducts(params: {
  from: string;
  to: string;
  limit?: number;
}): Promise<ProductUsage[]> {
  const rows = await prisma.stockMovement.groupBy({
    by: ["productId"],
    where: {
      type: "SERVICE_OUT",
      createdAt: {
        gte: new Date(`${params.from}T00:00:00-03:00`),
        lte: new Date(`${params.to}T23:59:59-03:00`),
      },
    },
    _sum: { quantityDelta: true },
    orderBy: { _sum: { quantityDelta: "asc" } }, // mais negativo = mais usado
    take: params.limit ?? 10,
  });

  const products = await prisma.product.findMany({
    where: { id: { in: rows.map((r) => r.productId) } },
    select: { id: true, name: true, unit: true, costCents: true },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  return rows.map((row) => {
    const product = byId.get(row.productId);
    const totalQuantity = Math.abs(toNumber(row._sum.quantityDelta ?? 0));
    return {
      productId: row.productId,
      productName: product?.name ?? "—",
      unit: product?.unit ?? "UN",
      totalQuantity,
      totalCostCents: Math.round(totalQuantity * (product?.costCents ?? 0)),
    };
  });
}

export async function getMostSoldProducts(params: {
  from: string;
  to: string;
  limit?: number;
}): Promise<ProductUsage[]> {
  const rows = await prisma.stockMovement.groupBy({
    by: ["productId"],
    where: {
      type: "SALE_OUT",
      createdAt: {
        gte: new Date(`${params.from}T00:00:00-03:00`),
        lte: new Date(`${params.to}T23:59:59-03:00`),
      },
    },
    _sum: { quantityDelta: true },
    orderBy: { _sum: { quantityDelta: "asc" } },
    take: params.limit ?? 10,
  });

  const products = await prisma.product.findMany({
    where: { id: { in: rows.map((r) => r.productId) } },
    select: { id: true, name: true, unit: true, salePriceCents: true, costCents: true },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  return rows.map((row) => {
    const product = byId.get(row.productId);
    const totalQuantity = Math.abs(toNumber(row._sum.quantityDelta ?? 0));
    return {
      productId: row.productId,
      productName: product?.name ?? "—",
      unit: product?.unit ?? "UN",
      totalQuantity,
      totalCostCents: Math.round(
        totalQuantity * (product?.salePriceCents ?? product?.costCents ?? 0),
      ),
    };
  });
}

/**
 * Reconciliação: compara o cache `currentStock` com a soma do ledger.
 * Não corrige automaticamente — apenas reporta. Corrigir exige decisão humana.
 */
export async function reconcileStock(): Promise<
  {
    productId: string;
    productName: string;
    cachedStock: number;
    ledgerStock: number;
    difference: number;
  }[]
> {
  const products = await prisma.product.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      name: true,
      currentStock: true,
      movements: { select: { quantityDelta: true } },
    },
  });

  const discrepancies: {
    productId: string;
    productName: string;
    cachedStock: number;
    ledgerStock: number;
    difference: number;
  }[] = [];

  for (const product of products) {
    const ledgerStock = product.movements.reduce(
      (sum, movement) => sum + toNumber(movement.quantityDelta),
      0,
    );
    const cachedStock = toNumber(product.currentStock);
    const difference = Math.round((cachedStock - ledgerStock) * 1000) / 1000;

    if (Math.abs(difference) > 0.0005) {
      discrepancies.push({
        productId: product.id,
        productName: product.name,
        cachedStock,
        ledgerStock: Math.round(ledgerStock * 1000) / 1000,
        difference,
      });
    }
  }

  return discrepancies;
}
