import { z } from "zod";
import { phoneSchema } from "./auth";

export const customerCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Informe o nome do cliente.")
    .max(160, "Nome muito longo."),
  phone: phoneSchema,
  email: z
    .string()
    .trim()
    .max(255)
    .email("E-mail inválido.")
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  notes: z.string().trim().max(2000, "Observação muito longa.").optional().nullable(),
});

export const customerUpdateSchema = customerCreateSchema.partial();

export const customerSearchSchema = z.object({
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export type CustomerCreateInput = z.input<typeof customerCreateSchema>;
export type CustomerUpdateInput = z.input<typeof customerUpdateSchema>;
