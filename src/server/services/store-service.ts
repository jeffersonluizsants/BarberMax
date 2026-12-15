import "server-only";

import { prisma } from "@/server/db/client";
import { AppError, errors } from "@/lib/errors";
import { writeAuditLog } from "@/server/audit/log";
import { getBusinessSettings } from "@/server/services/availability-service";
import { toLocalDateString } from "@/domain/time";
import type { Prisma } from "@/generated/prisma/client";
import type { StoreOrderInput } from "@/lib/validations/orders";

/**
 * Loja de produtos e pedidos.
 *
 * Regras de integridade:
 *  · disponibilidade = `current_stock - reservas ACTIVE`; pedir acima disso
 *    é recusado.
 *  · confirmar o pedido cria reservas; cancelar libera; entregar consome e
 *    dá baixa física no estoque (`ORDER_OUT`, SEM receita).
 *  · receita nasce apenas quando o pagamento é confirmado, com
 *    `UNIQUE(order_id)` — nunca duas vezes para o mesmo pedido.
 *  · reservas vencidas são liberadas e o pedido é cancelado com motivo.
 */

export type StoreProduct = {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  category: string | null;
  unit: string;
  priceCents: number;
  available: number | null;
  imageUrl: string | null;
};

export type OrderItemView = {
  id: string;
  productId: string | null;
  name: string;
  sku: string;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
};

export type OrderView = {
  id: string;
  numberLabel: string;
  code: string;
  status: string;
  paymentStatus: string;
  fulfillment: string;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  notes: string | null;
  reservationExpiresAt: string | null;
  confirmedAt: string | null;
  readyAt: string | null;
  deliveredAt: string | null;
  canceledAt: string | null;
  cancelReason: string | null;
  paidAt: string | null;
  paymentMethod: string | null;
  receivedCents: number | null;
  createdAt: string;
  customer: { id: string; name: string; phone: string; email: string | null };
  items: OrderItemView[];
};

type DbClient = Prisma.TransactionClient | typeof prisma;

function numberLabel(number: number): string {
  return `#${String(number).padStart(6, "0")}`;
}

function generateOrderCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let code = "PED";
  for (const byte of bytes) code += alphabet[byte % alphabet.length];
  return code;
}

async function reservedQuantities(
  db: DbClient,
  productIds: string[],
): Promise<Map<string, number>> {
  if (productIds.length === 0) return new Map();

  const rows = await db.stockReservation.groupBy({
    by: ["productId"],
    where: { productId: { in: productIds }, status: "ACTIVE" },
    _sum: { quantity: true },
  });

  return new Map(
    rows.map((row) => [row.productId, Number(row._sum.quantity ?? 0)]),
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Catálogo
// ─────────────────────────────────────────────────────────────────────────────

export async function listStoreProducts(): Promise<StoreProduct[]> {
  const rows = await prisma.product.findMany({
    where: {
      isActive: true,
      isVisibleInStore: true,
      deletedAt: null,
      salePriceCents: { not: null },
    },
    select: {
      id: true,
      sku: true,
      name: true,
      description: true,
      storeDescription: true,
      category: true,
      unit: true,
      currentStock: true,
      salePriceCents: true,
      imageUrl: true,
      trackStock: true,
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });

  const reserved = await reservedQuantities(
    prisma,
    rows.map((row) => row.id),
  );

  return rows.map((row) => {
    const stock = Number(row.currentStock);
    const available = row.trackStock
      ? Math.max(0, stock - (reserved.get(row.id) ?? 0))
      : null;

    return {
      id: row.id,
      sku: row.sku,
      name: row.name,
      description: row.storeDescription ?? row.description,
      category: row.category,
      unit: row.unit,
      priceCents: row.salePriceCents ?? 0,
      available,
      imageUrl: row.imageUrl,
    };
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Criação do pedido (cliente)
// ─────────────────────────────────────────────────────────────────────────────

export async function placeOrder(params: {
  userId: string;
  input: StoreOrderInput;
}): Promise<{ id: string; numberLabel: string; code: string; totalCents: number }> {
  const customer = await prisma.customer.findUnique({
    where: { userId: params.userId },
    select: { id: true, name: true, phone: true },
  });

  if (!customer) {
    throw errors.notFound(
      "Seu usuário ainda não está vinculado a um cadastro de cliente.",
    );
  }

  // Consolida itens repetidos.
  const quantities = new Map<string, number>();
  for (const item of params.input.items) {
    quantities.set(
      item.productId,
      (quantities.get(item.productId) ?? 0) + item.quantity,
    );
  }

  const ids = [...quantities.keys()];
  const products = await prisma.product.findMany({
    where: {
      id: { in: ids },
      isActive: true,
      isVisibleInStore: true,
      deletedAt: null,
      salePriceCents: { not: null },
    },
    select: {
      id: true,
      sku: true,
      name: true,
      currentStock: true,
      salePriceCents: true,
      trackStock: true,
      unit: true,
      subscriptionDiscountEligible: true,
    },
  });

  if (products.length !== ids.length) {
    throw errors.validation("Um ou mais produtos não estão disponíveis.");
  }

  const settings = await getBusinessSettings();
  const today = toLocalDateString(new Date(), settings.timezone);
  const todayDate = new Date(`${today}T00:00:00.000Z`);

  const subscription = await prisma.customerSubscription.findFirst({
    where: {
      customerId: customer.id,
      status: "ACTIVE",
      currentPeriodStart: { lte: todayDate },
      currentPeriodEnd: { gte: todayDate },
    },
    select: { id: true, productDiscountPercentBpsSnapshot: true },
  });

  const reserved = await reservedQuantities(prisma, ids);

  let subtotalCents = 0;

  const items = products.map((product) => {
    const quantity = quantities.get(product.id) ?? 0;
    if (quantity <= 0) {
      throw errors.validation("Quantidade inválida.");
    }

    if (product.trackStock) {
      const available =
        Number(product.currentStock) - (reserved.get(product.id) ?? 0);
      if (quantity > available) {
        throw new AppError(
          "STOCK_INSUFFICIENT",
          `Estoque insuficiente para ${product.name}. Disponível: ${Math.max(0, available)}.`,
        );
      }
    }

    const basePriceCents = product.salePriceCents ?? 0;
    const discountBps =
      subscription && product.subscriptionDiscountEligible
        ? subscription.productDiscountPercentBpsSnapshot
        : 0;
    const unitPriceCents = Math.round(
      (basePriceCents * (10_000 - discountBps)) / 10_000,
    );

    subtotalCents += Math.round(basePriceCents * quantity);

    return {
      productId: product.id,
      productNameSnapshot: product.name,
      skuSnapshot: product.sku,
      unitPriceCents,
      quantity,
      lineTotalCents: Math.round(unitPriceCents * quantity),
    };
  });

  const totalCents = items.reduce((sum, item) => sum + item.lineTotalCents, 0);
  const discountCents = Math.max(0, subtotalCents - totalCents);

  if (totalCents <= 0) {
    throw errors.validation("O pedido precisa ter valor maior que zero.");
  }

  const created = await prisma.$transaction(async (tx) => {
    const order = await tx.productOrder.create({
      data: {
        code: generateOrderCode(),
        customerId: customer.id,
        fulfillment: params.input.fulfillment,
        subtotalCents,
        discountCents,
        totalCents,
        subscriptionId: subscription?.id ?? null,
        notes: params.input.notes ?? null,
        items: { create: items },
      },
      select: { id: true, number: true, code: true, totalCents: true },
    });

    await writeAuditLog(tx, {
      actorUserId: params.userId,
      actorRole: "CLIENT",
      action: "order.create",
      entity: "product_order",
      entityId: order.id,
      after: {
        number: order.number,
        totalCents: order.totalCents,
        discountCents,
        items: items.length,
      },
    });

    return order;
  });

  return {
    id: created.id,
    numberLabel: numberLabel(created.number),
    code: created.code,
    totalCents: created.totalCents,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Leitura
// ─────────────────────────────────────────────────────────────────────────────

const ORDER_SELECT = {
  id: true,
  number: true,
  code: true,
  status: true,
  paymentStatus: true,
  fulfillment: true,
  subtotalCents: true,
  discountCents: true,
  totalCents: true,
  notes: true,
  reservationExpiresAt: true,
  confirmedAt: true,
  readyAt: true,
  deliveredAt: true,
  canceledAt: true,
  cancelReason: true,
  paidAt: true,
  paymentMethod: true,
  receivedCents: true,
  createdAt: true,
  customer: { select: { id: true, name: true, phone: true, email: true } },
  items: {
    select: {
      id: true,
      productId: true,
      productNameSnapshot: true,
      skuSnapshot: true,
      unitPriceCents: true,
      quantity: true,
      lineTotalCents: true,
    },
  },
} as const;

type OrderRow = Prisma.ProductOrderGetPayload<{ select: typeof ORDER_SELECT }>;

function toOrderView(row: OrderRow): OrderView {
  return {
    id: row.id,
    numberLabel: numberLabel(row.number),
    code: row.code,
    status: row.status,
    paymentStatus: row.paymentStatus,
    fulfillment: row.fulfillment,
    subtotalCents: row.subtotalCents,
    discountCents: row.discountCents,
    totalCents: row.totalCents,
    notes: row.notes,
    reservationExpiresAt: row.reservationExpiresAt?.toISOString() ?? null,
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    readyAt: row.readyAt?.toISOString() ?? null,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
    canceledAt: row.canceledAt?.toISOString() ?? null,
    cancelReason: row.cancelReason,
    paidAt: row.paidAt?.toISOString() ?? null,
    paymentMethod: row.paymentMethod,
    receivedCents: row.receivedCents,
    createdAt: row.createdAt.toISOString(),
    customer: row.customer,
    items: row.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      name: item.productNameSnapshot,
      sku: item.skuSnapshot,
      unitPriceCents: item.unitPriceCents,
      quantity: Number(item.quantity),
      lineTotalCents: item.lineTotalCents,
    })),
  };
}

export async function listCustomerOrders(userId: string): Promise<OrderView[]> {
  await expireStaleReservations();

  const customer = await prisma.customer.findUnique({
    where: { userId },
    select: { id: true },
  });

  if (!customer) return [];

  const rows = await prisma.productOrder.findMany({
    where: { customerId: customer.id },
    select: ORDER_SELECT,
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return rows.map(toOrderView);
}

export async function listOrders(params?: {
  status?: string;
  payment?: string;
  query?: string;
  limit?: number;
}): Promise<OrderView[]> {
  await expireStaleReservations();

  const query = params?.query?.trim();
  const digits = query?.replace(/\D/g, "");

  const rows = await prisma.productOrder.findMany({
    where: {
      ...(params?.status ? { status: params.status as never } : {}),
      ...(params?.payment ? { paymentStatus: params.payment as never } : {}),
      ...(query
        ? {
            OR: [
              { code: { contains: query, mode: "insensitive" } },
              ...(digits ? [{ number: Number(digits) }] : []),
              { customer: { name: { contains: query, mode: "insensitive" } } },
              { customer: { phone: { contains: digits || query } } },
            ],
          }
        : {}),
    },
    select: ORDER_SELECT,
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: params?.limit ?? 100,
  });

  return rows.map(toOrderView);
}

export async function getCustomerOrder(
  userId: string,
  orderId: string,
): Promise<OrderView> {
  const customer = await prisma.customer.findUnique({
    where: { userId },
    select: { id: true },
  });

  if (!customer) throw errors.notFound("Pedido não encontrado.");

  const row = await prisma.productOrder.findFirst({
    where: { id: orderId, customerId: customer.id },
    select: ORDER_SELECT,
  });

  if (!row) throw errors.notFound("Pedido não encontrado.");

  return toOrderView(row);
}

// ─────────────────────────────────────────────────────────────────────────────
// Reservas de estoque
// ─────────────────────────────────────────────────────────────────────────────

async function reserveOrderStock(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<void> {
  const order = await tx.productOrder.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      number: true,
      items: {
        select: {
          productId: true,
          quantity: true,
          productNameSnapshot: true,
          product: { select: { id: true, trackStock: true, currentStock: true, name: true } },
        },
      },
    },
  });

  if (!order) throw errors.notFound("Pedido não encontrado.");

  const settings = await tx.businessSetting.findUnique({
    where: { id: "1" },
    select: { orderReservationTtlHours: true },
  });
  const ttlHours = settings?.orderReservationTtlHours ?? 48;
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

  for (const item of order.items) {
    if (!item.productId || !item.product) continue;
    if (!item.product.trackStock) continue;

    // Serializa confirmações concorrentes do mesmo produto.
    await tx.$queryRaw`SELECT id FROM products WHERE id = ${item.productId} FOR UPDATE`;

    // Relê o saldo DEPOIS do lock: o valor lido antes pode estar velho.
    const locked = await tx.product.findUnique({
      where: { id: item.productId },
      select: { currentStock: true, trackStock: true },
    });
    if (!locked?.trackStock) continue;

    const existing = await tx.stockReservation.findUnique({
      where: {
        orderId_productId: { orderId, productId: item.productId },
      },
      select: { id: true, status: true },
    });

    if (existing?.status === "ACTIVE") continue;

    const reserved = await tx.stockReservation.aggregate({
      where: {
        productId: item.productId,
        status: "ACTIVE",
        orderId: { not: orderId },
      },
      _sum: { quantity: true },
    });

    const reservedOther = Number(reserved._sum.quantity ?? 0);
    const available = Number(locked.currentStock) - reservedOther;

    if (Number(item.quantity) > available) {
      throw new AppError(
        "STOCK_INSUFFICIENT",
        `Estoque insuficiente para ${item.productNameSnapshot}. Disponível: ${Math.max(0, available)}.`,
      );
    }

    if (existing) {
      await tx.stockReservation.update({
        where: { id: existing.id },
        data: { status: "ACTIVE", quantity: item.quantity, expiresAt, releasedAt: null },
      });
    } else {
      await tx.stockReservation.create({
        data: {
          orderId,
          productId: item.productId,
          quantity: item.quantity,
          status: "ACTIVE",
          expiresAt,
        },
      });
    }
  }

  await tx.productOrder.update({
    where: { id: orderId },
    data: { reservationExpiresAt: expiresAt },
  });
}

async function releaseOrderReservations(
  tx: Prisma.TransactionClient,
  orderId: string,
  status: "RELEASED" | "EXPIRED" = "RELEASED",
): Promise<void> {
  await tx.stockReservation.updateMany({
    where: { orderId, status: "ACTIVE" },
    data: { status, releasedAt: new Date() },
  });
}

async function consumeOrderReservations(
  tx: Prisma.TransactionClient,
  orderId: string,
  actorUserId: string,
): Promise<void> {
  const order = await tx.productOrder.findUnique({
    where: { id: orderId },
    select: { number: true },
  });

  const reservations = await tx.stockReservation.findMany({
    where: { orderId, status: "ACTIVE" },
    select: {
      id: true,
      productId: true,
      quantity: true,
      product: { select: { name: true, trackStock: true, costCents: true } },
    },
  });

  for (const reservation of reservations) {
    if (reservation.product.trackStock) {
      const decremented = await tx.product.updateMany({
        where: {
          id: reservation.productId,
          currentStock: { gte: reservation.quantity },
        },
        data: { currentStock: { decrement: reservation.quantity } },
      });

      if (decremented.count === 0) {
        throw new AppError(
          "STOCK_INSUFFICIENT",
          `Estoque insuficiente para ${reservation.product.name} no momento da entrega.`,
        );
      }

      await tx.stockMovement.create({
        data: {
          productId: reservation.productId,
          type: "ORDER_OUT",
          quantityDelta: -Number(reservation.quantity),
          unitCostCents: reservation.product.costCents,
          reason: `Pedido ${numberLabel(order?.number ?? 0)}`,
          createdById: actorUserId,
        },
      });
    }

    await tx.stockReservation.update({
      where: { id: reservation.id },
      data: { status: "CONSUMED", releasedAt: new Date() },
    });
  }
}

/** Libera reservas vencidas e cancela os pedidos correspondentes. */
export async function expireStaleReservations(): Promise<number> {
  const now = new Date();
  const stale = await prisma.stockReservation.findMany({
    where: { status: "ACTIVE", expiresAt: { lt: now } },
    select: { orderId: true },
    distinct: ["orderId"],
    take: 100,
  });

  let expired = 0;
  for (const row of stale) {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.productOrder.updateMany({
        where: {
          id: row.orderId,
          status: { in: ["RECEIVED", "AWAITING_CONFIRMATION", "PREPARING", "READY"] },
        },
        data: {
          status: "CANCELED",
          canceledAt: now,
          cancelReason: "Reserva de estoque expirada",
        },
      });

      if (updated.count === 0) return;

      await releaseOrderReservations(tx, row.orderId, "EXPIRED");

      await writeAuditLog(tx, {
        actorUserId: null,
        actorRole: "SYSTEM",
        action: "order.expire_reservation",
        entity: "product_order",
        entityId: row.orderId,
        after: { status: "CANCELED", reason: "Reserva de estoque expirada" },
      });

      expired += 1;
    });
  }

  return expired;
}

// ─────────────────────────────────────────────────────────────────────────────
// Transições operacionais
// ─────────────────────────────────────────────────────────────────────────────

const STATUS_TIMESTAMP: Partial<
  Record<string, "confirmedAt" | "readyAt" | "deliveredAt">
> = {
  PREPARING: "confirmedAt",
  READY: "readyAt",
  DELIVERED: "deliveredAt",
};

export async function processOrderStatus(
  orderId: string,
  action: "acknowledge" | "prepare" | "ready" | "deliver" | "cancel",
  actor: { userId: string; role: string },
  reason?: string | null,
): Promise<{ status: string }> {
  const updated = await prisma.$transaction(async (tx) => {
    const order = await tx.productOrder.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        number: true,
        status: true,
        paymentStatus: true,
      },
    });

    if (!order) throw errors.notFound("Pedido não encontrado.");

    if (order.status === "CANCELED") {
      throw new AppError("INVALID_STATE", "Este pedido já está cancelado.");
    }
    if (order.status === "DELIVERED") {
      throw new AppError("INVALID_STATE", "Este pedido já foi entregue.");
    }

    if (action === "cancel") {
      if (order.paymentStatus === "PAID") {
        throw new AppError(
          "INVALID_STATE",
          "Estorne o pagamento antes de cancelar o pedido.",
        );
      }

      const result = await tx.productOrder.updateMany({
        where: { id: orderId, status: { notIn: ["DELIVERED", "CANCELED"] } },
        data: {
          status: "CANCELED",
          canceledAt: new Date(),
          cancelReason: reason?.trim() || "Cancelado pela barbearia",
        },
      });

      if (result.count === 0) {
        throw new AppError("INVALID_STATE", "Este pedido não pode ser cancelado.");
      }

      await releaseOrderReservations(tx, orderId);

      await writeAuditLog(tx, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: "order.cancel",
        entity: "product_order",
        entityId: orderId,
        before: { status: order.status },
        after: { status: "CANCELED", reason: reason ?? null },
      });

      return { status: "CANCELED" };
    }

    const flow: Record<
      Exclude<typeof action, "cancel">,
      { from: string[]; to: string }
    > = {
      acknowledge: { from: ["RECEIVED"], to: "AWAITING_CONFIRMATION" },
      prepare: { from: ["RECEIVED", "AWAITING_CONFIRMATION"], to: "PREPARING" },
      ready: { from: ["PREPARING"], to: "READY" },
      deliver: { from: ["READY", "PREPARING"], to: "DELIVERED" },
    };

    const step = flow[action];

    if (action === "prepare") {
      await reserveOrderStock(tx, orderId);
    }

    if (action === "deliver") {
      await consumeOrderReservations(tx, orderId, actor.userId);
    }

    const result = await tx.productOrder.updateMany({
      where: { id: orderId, status: { in: step.from as never[] } },
      data: {
        status: step.to as never,
        ...(STATUS_TIMESTAMP[step.to]
          ? { [STATUS_TIMESTAMP[step.to]!]: new Date() }
          : {}),
      },
    });

    if (result.count === 0) {
      throw new AppError(
        "INVALID_STATE",
        "Este pedido não está no status necessário para esta ação.",
      );
    }

    if (action === "deliver") {
      await tx.stockReservation.updateMany({
        where: { orderId, status: "ACTIVE" },
        data: { status: "CONSUMED", releasedAt: new Date() },
      });
    }

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: `order.${action}`,
      entity: "product_order",
      entityId: orderId,
      before: { status: order.status },
      after: { status: step.to },
    });

    return { status: step.to };
  });

  return updated;
}

// ─────────────────────────────────────────────────────────────────────────────
// Pagamento
// ─────────────────────────────────────────────────────────────────────────────

async function resolveOrderCategoryId(
  tx: Prisma.TransactionClient,
): Promise<string | null> {
  const category = await tx.financialCategory.findFirst({
    where: { name: "Venda de produtos", type: "INCOME" },
    select: { id: true },
  });
  return category?.id ?? null;
}

export async function confirmOrderPayment(
  orderId: string,
  params: {
    method?: string | null;
    receivedCents?: number | null;
    paidAt?: string | null;
  },
  actor: { userId: string; role: string },
): Promise<{ amountCents: number }> {
  return prisma.$transaction(async (tx) => {
    const order = await tx.productOrder.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        number: true,
        status: true,
        paymentStatus: true,
        totalCents: true,
        customer: { select: { name: true } },
      },
    });

    if (!order) throw errors.notFound("Pedido não encontrado.");
    if (order.status === "CANCELED") {
      throw new AppError("INVALID_STATE", "Pedido cancelado não pode ser pago.");
    }
    if (order.paymentStatus === "PAID") {
      throw errors.conflict("Este pedido já está pago.");
    }
    if (order.paymentStatus === "REFUNDED") {
      throw new AppError("INVALID_STATE", "Pagamento estornado não pode ser reativado.");
    }
    if (order.totalCents <= 0) {
      throw errors.validation("Pedido sem valor a receber.");
    }

    const now = new Date();
    const paidAt = params.paidAt
      ? new Date(`${params.paidAt}T12:00:00.000Z`)
      : now;
    const method = (params.method ?? "CASH") as never;

    const updated = await tx.productOrder.updateMany({
      where: { id: orderId, paymentStatus: { in: ["PENDING", "OVERDUE"] } },
      data: {
        paymentStatus: "PAID",
        paidAt,
        paymentMethod: method,
        receivedCents: params.receivedCents ?? order.totalCents,
        paymentConfirmedById: actor.userId,
      },
    });

    if (updated.count === 0) {
      throw new AppError("INVALID_STATE", "Este pedido não está pendente.");
    }

    const categoryId = await resolveOrderCategoryId(tx);
    const today = new Date().toISOString().slice(0, 10);

    await tx.financialTransaction.create({
      data: {
        type: "INCOME",
        categoryId,
        description: `Pedido ${numberLabel(order.number)} — ${order.customer.name}`,
        amountCents: order.totalCents,
        status: "PAID",
        competenceDate: new Date(`${today}T00:00:00.000Z`),
        paidAt,
        method,
        orderId: order.id,
        createdById: actor.userId,
      },
    });

    const loyaltyService = await import("./loyalty-service");
    await loyaltyService.awardOrderLoyalty(tx, {
      orderId: order.id,
      actorUserId: actor.userId,
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "order.payment.confirm",
      entity: "product_order",
      entityId: orderId,
      before: { paymentStatus: order.paymentStatus },
      after: {
        paymentStatus: "PAID",
        method,
        amountCents: order.totalCents,
      },
    });

    return { amountCents: order.totalCents };
  });
}

export async function refundOrderPayment(
  orderId: string,
  reason: string,
  actor: { userId: string; role: string },
): Promise<void> {
  if (!reason || reason.trim().length < 3) {
    throw errors.validation("Informe o motivo do estorno.", {
      reason: ["Motivo obrigatório."],
    });
  }

  await prisma.$transaction(async (tx) => {
    const order = await tx.productOrder.findUnique({
      where: { id: orderId },
      select: { id: true, paymentStatus: true, totalCents: true },
    });

    if (!order) throw errors.notFound("Pedido não encontrado.");
    if (order.paymentStatus !== "PAID") {
      throw new AppError("INVALID_STATE", "Este pedido não está pago.");
    }

    await tx.productOrder.update({
      where: { id: orderId },
      data: { paymentStatus: "REFUNDED" },
    });

    await tx.financialTransaction.updateMany({
      where: { orderId, status: "PAID" },
      data: {
        status: "CANCELED",
        canceledAt: new Date(),
        cancelReason: reason.trim().slice(0, 300),
      },
    });

    const loyaltyService = await import("./loyalty-service");
    await loyaltyService.reverseOrderLoyalty(tx, {
      orderId,
      actorUserId: actor.userId,
      reason: `Estorno de pedido: ${reason.trim().slice(0, 200)}`,
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "order.payment.refund",
      entity: "product_order",
      entityId: orderId,
      before: { paymentStatus: "PAID" },
      after: { paymentStatus: "REFUNDED", reason: reason.trim() },
    });
  });
}

export async function markOrderPaymentOverdue(
  orderId: string,
  actor: { userId: string; role: string },
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const updated = await tx.productOrder.updateMany({
      where: { id: orderId, paymentStatus: "PENDING", status: { not: "CANCELED" } },
      data: { paymentStatus: "OVERDUE" },
    });

    if (updated.count === 0) {
      throw new AppError(
        "INVALID_STATE",
        "Somente pedidos com pagamento pendente podem ser marcados como atrasados.",
      );
    }

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "order.payment.overdue",
      entity: "product_order",
      entityId: orderId,
      after: { paymentStatus: "OVERDUE" },
    });
  });
}
