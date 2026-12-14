import { z } from "zod";

/** Loja e pedidos de produtos. */

export const storeOrderItemSchema = z.object({
  productId: z.string().uuid("Produto inválido."),
  quantity: z
    .number()
    .positive("Quantidade deve ser maior que zero.")
    .max(999, "Quantidade acima do limite."),
});

export const storeOrderSchema = z.object({
  items: z
    .array(storeOrderItemSchema)
    .min(1, "Adicione ao menos um produto.")
    .max(50, "Pedido acima do limite de itens."),
  fulfillment: z
    .enum(["PICKUP", "WITH_APPOINTMENT", "OTHER"])
    .default("PICKUP"),
  notes: z.string().trim().max(1000, "Observação muito longa.").optional().nullable(),
});

export const orderStatusActionSchema = z.object({
  action: z.enum([
    "acknowledge",
    "prepare",
    "ready",
    "deliver",
    "cancel",
  ]),
  reason: z.string().trim().max(300).optional().nullable(),
});

export const orderPaymentActionSchema = z.object({
  action: z.enum(["pay", "refund", "overdue"]),
  method: z
    .enum(["CASH", "PIX", "CREDIT", "DEBIT", "OTHER"])
    .optional()
    .nullable(),
  receivedCents: z
    .number()
    .int()
    .min(0)
    .max(10_000_000)
    .optional()
    .nullable(),
  paidAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
    .optional()
    .nullable(),
  reason: z.string().trim().max(300).optional().nullable(),
});

export const orderQuerySchema = z.object({
  status: z
    .enum([
      "RECEIVED",
      "AWAITING_CONFIRMATION",
      "PREPARING",
      "READY",
      "DELIVERED",
      "CANCELED",
    ])
    .optional(),
  payment: z.enum(["PENDING", "PAID", "OVERDUE", "REFUNDED"]).optional(),
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(100),
});

export type StoreOrderInput = z.output<typeof storeOrderSchema>;
export type OrderStatusAction = z.output<typeof orderStatusActionSchema>;
export type OrderPaymentAction = z.output<typeof orderPaymentActionSchema>;
