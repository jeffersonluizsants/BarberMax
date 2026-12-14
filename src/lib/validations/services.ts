import { z } from "zod";

const moneyCents = z
  .number()
  .int("Valor deve ser inteiro em centavos.")
  .min(0, "Valor não pode ser negativo.")
  .max(10_000_000, "Valor acima do limite permitido.");

const durationMin = z
  .number()
  .int("Duração deve ser inteira.")
  .min(5, "Duração mínima de 5 minutos.")
  .max(480, "Duração máxima de 8 horas.");

const bufferMin = z
  .number()
  .int()
  .min(0, "Buffer não pode ser negativo.")
  .max(120, "Buffer máximo de 2 horas.");

export const serviceConsumptionSchema = z.object({
  productId: z.string().uuid("Produto inválido."),
  quantity: z
    .number()
    .positive("Quantidade deve ser maior que zero.")
    .max(10_000, "Quantidade acima do limite."),
});

export const serviceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Informe o nome do serviço.")
    .max(120, "Nome muito longo."),
  description: z.string().trim().max(2000, "Descrição muito longa.").optional().nullable(),
  categoryId: z.string().uuid("Categoria inválida.").optional().nullable(),
  priceCents: moneyCents,
  durationMin,
  bufferBeforeMin: bufferMin.default(0),
  bufferAfterMin: bufferMin.default(0),
  imageUrl: z
    .string()
    .trim()
    .url("Informe uma URL válida.")
    .max(500)
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  sortOrder: z.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
  autoConsumeStock: z.boolean().default(false),
  /** Pontos de fidelidade específicos; null usa a regra do programa. */
  loyaltyPointsOverride: z
    .number()
    .int()
    .min(0, "Não pode ser negativo.")
    .max(10_000, "Valor acima do limite.")
    .optional()
    .nullable(),
  /** Produtos consumidos por atendimento (aplicado só se autoConsumeStock). */
  consumption: z.array(serviceConsumptionSchema).max(50).default([]),
  /** Profissionais habilitados a executar o serviço. */
  professionalIds: z.array(z.string().uuid()).max(50).default([]),
});

export const serviceUpdateSchema = serviceSchema.partial().extend({
  // Em edição, os campos de consumo e profissionais substituem o conjunto.
  consumption: z.array(serviceConsumptionSchema).max(50).optional(),
  professionalIds: z.array(z.string().uuid()).max(50).optional(),
});

export const deactivateServiceSchema = z.object({
  /** Se true, mantém o histórico e apenas oculta do catálogo. */
  hard: z.boolean().optional().default(false),
});

export type ServiceInput = z.output<typeof serviceSchema>;
export type ServiceUpdateInput = z.output<typeof serviceUpdateSchema>;
