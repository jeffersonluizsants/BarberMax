import { z } from "zod";

/** Esquemas compartilhados entre cliente e servidor. */

export const emailSchema = z
  .string()
  .trim()
  .min(1, "Informe o e-mail.")
  .max(255, "E-mail muito longo.")
  .email("E-mail inválido.")
  .transform((value) => value.toLowerCase());

/**
 * Telefone brasileiro. Aceita máscara e normaliza para apenas dígitos
 * com DDI (ex.: 5571999999999).
 */
export const phoneSchema = z
  .string()
  .trim()
  .min(1, "Informe o telefone.")
  .transform((value) => value.replace(/\D/g, ""))
  .refine((digits) => digits.length === 10 || digits.length === 11, {
    message: "Telefone deve ter 10 ou 11 dígitos (com DDD).",
  })
  .transform((digits) => `55${digits}`);

export const passwordSchema = z
  .string()
  .min(8, "A senha deve ter pelo menos 8 caracteres.")
  .max(128, "A senha deve ter no máximo 128 caracteres.")
  .refine((value) => /[a-zA-Z]/.test(value), {
    message: "A senha deve conter ao menos uma letra.",
  })
  .refine((value) => /\d/.test(value), {
    message: "A senha deve conter ao menos um número.",
  });

export const nameSchema = z
  .string()
  .trim()
  .min(2, "Informe seu nome.")
  .max(160, "Nome muito longo.");

export const registerSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
  acceptTerms: z
    .boolean()
    .refine((value) => value === true, "É necessário aceitar os termos e a política de privacidade."),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Informe a senha."),
  rememberMe: z.boolean().optional().default(false),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, "Token ausente."),
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Confirme a senha."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "As senhas não conferem.",
    path: ["confirmPassword"],
  });

export const updateProfileSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
    .optional()
    .or(z.literal("")),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Informe a senha atual."),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, "Confirme a nova senha."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "As senhas não conferem.",
    path: ["confirmPassword"],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: "A nova senha deve ser diferente da atual.",
    path: ["newPassword"],
  });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
