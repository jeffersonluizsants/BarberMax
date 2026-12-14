import { z } from "zod";
import { emailSchema, nameSchema, phoneSchema } from "./auth";

export const roleSchema = z.enum([
  "CLIENT",
  "BARBER",
  "RECEPTIONIST",
  "PROFESSIONAL",
  "ADMIN",
]);

export const userCreateSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema.optional().nullable(),
  role: roleSchema,
});

export const userUpdateSchema = z.object({
  name: nameSchema.optional(),
  email: emailSchema.optional(),
  phone: phoneSchema.optional().nullable(),
});

export const userStatusSchema = z.object({
  status: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED"]),
});

export const userRolesSchema = z.object({
  roles: z.array(roleSchema).min(1, "Selecione ao menos um papel."),
});

export const userQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  role: roleSchema.optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED", "PENDING"]).optional(),
});

export const auditQuerySchema = z.object({
  action: z.string().trim().max(80).optional(),
  entity: z.string().trim().max(60).optional(),
  actorId: z.string().uuid().optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(300).optional().default(100),
});

export type UserCreateInput = z.output<typeof userCreateSchema>;
export type UserUpdateInput = z.output<typeof userUpdateSchema>;
