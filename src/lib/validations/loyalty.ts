import { z } from "zod";

/** Validações do programa de fidelidade (UI + API). */

const moneyCents = z
  .number()
  .int("Valor deve ser inteiro em centavos.")
  .min(0, "Valor não pode ser negativo.")
  .max(10_000_000, "Valor acima do limite.");

export const loyaltyProgramSchema = z.object({
  isActive: z.boolean().default(true),
  pointsPerService: z
    .number()
    .int("Use um número inteiro.")
    .min(0, "Não pode ser negativo.")
    .max(10_000),
  productPointsPerTenReais: z
    .number()
    .int("Use um número inteiro.")
    .min(0, "Não pode ser negativo.")
    .max(1_000),
  subscriptionServicePoints: z
    .number()
    .int("Use um número inteiro.")
    .min(0, "Não pode ser negativo.")
    .max(10_000)
    .default(0),
  stampGoal: z
    .number()
    .int("Use um número inteiro.")
    .min(1, "A meta deve ser de pelo menos 1 serviço.")
    .max(100, "Meta máxima de 100 serviços."),
  stampRewardLabel: z
    .string()
    .trim()
    .min(2, "Informe o nome do benefício.")
    .max(120, "Nome muito longo."),
  stampRewardServiceId: z
    .string()
    .uuid("Serviço inválido.")
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
});

export const loyaltyRewardSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Informe o nome da recompensa.")
    .max(140, "Nome muito longo."),
  description: z
    .string()
    .trim()
    .max(2000, "Descrição muito longa.")
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  costPoints: z
    .number()
    .int("Use um número inteiro.")
    .min(1, "O custo deve ser maior que zero.")
    .max(1_000_000, "Custo acima do limite."),
  kind: z
    .enum(["DISCOUNT", "FREE_SERVICE", "PRODUCT", "KIT", "CUSTOM"])
    .default("CUSTOM"),
  valueCents: moneyCents.optional().nullable(),
  serviceId: z
    .string()
    .uuid("Serviço inválido.")
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  productId: z
    .string()
    .uuid("Produto inválido.")
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});

export const loyaltyRewardUpdateSchema = loyaltyRewardSchema.partial();

export const redemptionRequestSchema = z.object({
  rewardId: z.string().uuid("Recompensa inválida."),
});

export const redemptionActionSchema = z.object({
  reason: z.string().trim().max(300).optional().nullable(),
});

export const stampRewardUseSchema = z.object({
  appointmentId: z
    .string()
    .uuid("Atendimento inválido.")
    .optional()
    .nullable(),
  notes: z.string().trim().max(300).optional().nullable(),
});

export const loyaltyQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export type LoyaltyProgramInput = z.output<typeof loyaltyProgramSchema>;
export type LoyaltyRewardInput = z.output<typeof loyaltyRewardSchema>;
export type LoyaltyRewardUpdateInput = z.output<typeof loyaltyRewardUpdateSchema>;
