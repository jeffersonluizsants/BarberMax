import { z } from "zod";

/**
 * Validações financeiras.
 *
 * Regra central: dinheiro em centavos inteiros; nunca float.
 */

const money = z
  .number()
  .int("Valor deve ser inteiro em centavos.")
  .min(1, "Valor deve ser maior que zero.")
  .max(1_000_000_000, "Valor acima do limite.");

const optionalMoney = z
  .number()
  .int("Valor deve ser inteiro em centavos.")
  .min(0, "Valor não pode ser negativo.")
  .max(1_000_000_000)
  .optional()
  .nullable();

export const paymentMethodSchema = z.enum([
  "CASH",
  "PIX",
  "CREDIT",
  "DEBIT",
  "OTHER",
]);

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  CASH: "Dinheiro",
  PIX: "Pix",
  CREDIT: "Cartão de crédito",
  DEBIT: "Cartão de débito",
  OTHER: "Outro",
};

export const financialStatusSchema = z.enum(["PENDING", "PAID", "CANCELED"]);

/** Finalização do atendimento, com pagamento opcional. */
export const completionPaymentSchema = z.object({
  method: paymentMethodSchema.optional(),
  /** Se true, a receita entra no caixa imediatamente. */
  markPaid: z.boolean().optional().default(true),
  /** Permite valor diferente (desconto/acréscimo). Padrão: preço do atendimento. */
  amountCents: optionalMoney,
});

export const incomeSchema = z.object({
  description: z.string().trim().min(3, "Descreva a receita.").max(240),
  categoryId: z.string().uuid("Categoria inválida.").optional().nullable(),
  amountCents: money,
  method: paymentMethodSchema,
  status: financialStatusSchema.default("PAID"),
  /** Data de competência (padrão: hoje). */
  competenceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
    .optional(),
  paidAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
    .optional()
    .nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const expenseSchema = z
  .object({
    description: z.string().trim().min(3, "Descreva a despesa.").max(240),
    categoryId: z.string().uuid("Categoria inválida.").optional().nullable(),
    amountCents: money,
    method: paymentMethodSchema.optional().nullable(),
    status: financialStatusSchema.default("PENDING"),
    dueDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Vencimento inválido.")
      .optional()
      .nullable(),
    paidAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Data de pagamento inválida.")
      .optional()
      .nullable(),
    notes: z.string().trim().max(2000).optional().nullable(),
    supplier: z.string().trim().max(140).optional().nullable(),
  })
  .superRefine((value, ctx) => {
    if (value.status === "PAID" && !value.paidAt) {
      ctx.addIssue({
        code: "custom",
        path: ["paidAt"],
        message: "Informe a data de pagamento.",
      });
    }
    if (value.status === "PENDING" && !value.dueDate) {
      ctx.addIssue({
        code: "custom",
        path: ["dueDate"],
        message: "Informe o vencimento.",
      });
    }
  });

export const transactionQuerySchema = z.object({
  type: z.enum(["INCOME", "EXPENSE"]).optional(),
  status: financialStatusSchema.optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export const periodQuerySchema = z.object({
  /** "day" | "week" | "month" | "year" */
  period: z.enum(["day", "week", "month", "year"]).optional().default("month"),
});

export type IncomeInput = z.output<typeof incomeSchema>;
export type ExpenseInput = z.output<typeof expenseSchema>;
export type CompletionPaymentInput = z.output<typeof completionPaymentSchema>;
