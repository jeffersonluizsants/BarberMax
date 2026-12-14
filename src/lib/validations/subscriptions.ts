import { z } from "zod";

/** Planos e assinaturas. */

const moneyCents = z
  .number()
  .int("Valor deve ser inteiro em centavos.")
  .min(1, "O valor deve ser maior que zero.")
  .max(10_000_000, "Valor acima do limite.");

export const subscriptionPlanSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Informe o nome do plano.")
    .max(120, "Nome muito longo."),
  description: z
    .string()
    .trim()
    .max(2000, "Descrição muito longa.")
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  priceCents: moneyCents,
  includedServices: z
    .number()
    .int("Use um número inteiro.")
    .min(1, "Inclua pelo menos um serviço.")
    .max(100, "Limite de 100 serviços."),
  durationDays: z.number().int().min(1).max(366).default(30),
  productDiscountPercentBps: z.number().int().min(0).max(10_000).default(0),
  priorityBooking: z.boolean().default(true),
  benefits: z.array(z.string().trim().max(160)).max(20).default([]),
  serviceIds: z.array(z.string().uuid()).max(100).default([]),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});

export const subscriptionPlanUpdateSchema = subscriptionPlanSchema.partial().extend({
  serviceIds: z.array(z.string().uuid()).max(100).optional(),
});

export const subscriptionRequestSchema = z.object({
  planId: z.string().uuid("Plano inválido."),
});

export const subscriptionPaymentActionSchema = z.object({
  action: z.enum(["pay", "overdue", "refund"]),
  method: z.enum(["CASH", "PIX", "CREDIT", "DEBIT", "OTHER"]).optional().nullable(),
  paidAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
    .optional()
    .nullable(),
  reason: z.string().trim().max(300).optional().nullable(),
});

export const subscriptionCancelSchema = z.object({
  reason: z.string().trim().max(300).optional().nullable(),
});

export const subscriptionQuerySchema = z.object({
  status: z
    .enum(["PENDING", "ACTIVE", "OVERDUE", "EXPIRED", "CANCELED"])
    .optional(),
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(100),
});

export type SubscriptionPlanInput = z.output<typeof subscriptionPlanSchema>;
