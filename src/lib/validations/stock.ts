import { z } from "zod";

/**
 * Validações do módulo de estoque.
 *
 * Quantidades usam até 3 casas decimais (ml, g, frações de unidade).
 * Valores monetários permanecem em centavos inteiros.
 */

const quantity = z
  .number()
  .positive("Quantidade deve ser maior que zero.")
  .max(1_000_000, "Quantidade acima do limite.")
  .refine(
    (value) => Math.abs(Math.round(value * 1000) - value * 1000) < 1e-9,
    "Use no máximo 3 casas decimais.",
  );

const money = z
  .number()
  .int("Valor deve ser inteiro em centavos.")
  .min(0, "Valor não pode ser negativo.")
  .max(100_000_000, "Valor acima do limite.");

export const stockUnitSchema = z.enum(["UN", "ML", "G", "L", "KG"]);

export const productCreateSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(1, "Informe o código do produto.")
    .max(60, "Código muito longo.")
    .transform((value) => value.toUpperCase()),
  name: z.string().trim().min(2, "Informe o nome do produto.").max(140),
  category: z.string().trim().max(80).optional().nullable(),
  description: z.string().trim().max(2000).optional().nullable(),
  unit: stockUnitSchema.default("UN"),
  /** Estoque inicial — gera movimentação de entrada, não é "saldo mágico". */
  initialQuantity: z
    .number()
    .min(0, "Estoque inicial não pode ser negativo.")
    .max(1_000_000)
    .default(0),
  minStock: z.number().min(0).max(1_000_000).default(0),
  costCents: money.default(0),
  salePriceCents: money.optional().nullable(),
  supplier: z.string().trim().max(140).optional().nullable(),
  imageUrl: z
    .string()
    .trim()
    .max(500)
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  trackStock: z.boolean().default(true),
  isActive: z.boolean().default(true),
  /** Vitrine da loja: independente de estar ativo no controle interno. */
  isVisibleInStore: z.boolean().default(false),
  storeDescription: z.string().trim().max(2000).optional().nullable(),
  subscriptionDiscountEligible: z.boolean().default(false),
});

export const productUpdateSchema = productCreateSchema
  .omit({ initialQuantity: true })
  .partial();

export const productSearchSchema = z.object({
  q: z.string().trim().max(120).optional(),
  onlyLowStock: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .optional()
    .transform((value) => value === true || value === "true"),
});

/** Tipos que o usuário pode lançar manualmente. */
export const manualMovementTypes = [
  "PURCHASE_IN",
  "ADJUSTMENT",
  "LOSS",
  "RETURN",
  "SALE_OUT",
] as const;

export const movementSchema = z
  .object({
    productId: z.string().uuid("Produto inválido."),
    type: z.enum(manualMovementTypes),
    /**
     * Para ADJUSTMENT, é a quantidade CONTADA (absoluta).
     * Para os demais, é a quantidade movimentada (sempre positiva).
     */
    quantity: z.number().min(0, "Quantidade não pode ser negativa."),
    unitCostCents: money.optional().nullable(),
    /** Preço unitário na venda (padrão: preço cadastrado no produto). */
    salePriceCents: money.optional().nullable(),
    /** Forma de pagamento da venda. */
    method: z.enum(["CASH", "PIX", "CREDIT", "DEBIT", "OTHER"]).optional().nullable(),
    reason: z.string().trim().max(300).optional().nullable(),
  })
  .superRefine((value, ctx) => {
    if (value.type === "ADJUSTMENT") {
      if (value.quantity < 0) {
        ctx.addIssue({
          code: "custom",
          path: ["quantity"],
          message: "Informe a quantidade contada.",
        });
      }
      if (!value.reason || value.reason.length < 3) {
        ctx.addIssue({
          code: "custom",
          path: ["reason"],
          message: "Ajuste de inventário exige justificativa.",
        });
      }
      return;
    }

    if (value.quantity <= 0) {
      ctx.addIssue({
        code: "custom",
        path: ["quantity"],
        message: "Quantidade deve ser maior que zero.",
      });
    }

    if (value.type === "LOSS" && (!value.reason || value.reason.length < 3)) {
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: "Registre o motivo da perda.",
      });
    }
  });

export const movementQuerySchema = z.object({
  productId: z.string().uuid().optional(),
  type: z
    .enum([
      "PURCHASE_IN",
      "SERVICE_OUT",
      "SALE_OUT",
      "ADJUSTMENT",
      "LOSS",
      "RETURN",
    ])
    .optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export type ProductCreateInput = z.output<typeof productCreateSchema>;
export type ProductUpdateInput = z.output<typeof productUpdateSchema>;
export type MovementInput = z.output<typeof movementSchema>;
export { quantity as stockQuantitySchema, money as stockMoneySchema };
