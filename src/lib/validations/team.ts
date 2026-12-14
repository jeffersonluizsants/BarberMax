import { z } from "zod";

/**
 * Validações do cadastro de equipe.
 *
 * Compartilhadas entre a UI e as Route Handlers. A regra de negócio
 * (quem pode ser cadastrado, proteção do último admin) fica no serviço —
 * aqui só garantimos o formato.
 */

/** Papéis que o proprietário pode atribuir a um funcionário. */
export const TEAM_ROLES = ["BARBER", "RECEPTIONIST", "PROFESSIONAL"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida (use AAAA-MM-DD).");

const cpf = z
  .string()
  .trim()
  .regex(/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/, "CPF inválido.")
  .optional()
  .nullable()
  .or(z.literal("").transform(() => null));

const phone = z
  .string()
  .trim()
  .min(8, "Telefone muito curto.")
  .max(20, "Telefone muito longo.")
  .optional()
  .nullable()
  .or(z.literal("").transform(() => null));

const hexColor = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida (use #RRGGBB).")
  .optional();

export const teamMemberSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Informe o nome do funcionário.")
    .max(120, "Nome muito longo."),
  email: z
    .string()
    .trim()
    .min(1, "Informe o e-mail.")
    .email("E-mail inválido.")
    .max(180),
  phone,
  cpf,
  specialty: z
    .string()
    .trim()
    .max(120, "Especialidade muito longa.")
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  address: z
    .string()
    .trim()
    .max(500, "Endereço muito longo.")
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  hireDate: dateOnly.optional().nullable().or(z.literal("").transform(() => null)),
  photoUrl: z
    .string()
    .trim()
    .url("Informe uma URL válida.")
    .max(500)
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  color: hexColor,
  bio: z
    .string()
    .trim()
    .max(2000, "Texto muito longo.")
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  role: z.enum(TEAM_ROLES, { message: "Selecione um perfil de acesso." }),
  /** Serviços que o profissional executa. */
  serviceIds: z.array(z.string().uuid()).max(200).optional().default([]),
  /** Comissão em pontos-base (1000 = 10%). Apenas preparação, sem cálculo. */
  commissionPercentBps: z.number().int().min(0).max(10_000).optional().default(0),
  /** Se aparece como opção de escolha no agendamento online. */
  acceptsOnlineBooking: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
});

export const teamMemberUpdateSchema = teamMemberSchema
  .partial()
  .extend({
    // Em edição substituem o conjunto quando enviados.
    serviceIds: z.array(z.string().uuid()).max(200).optional(),
    role: z.enum(TEAM_ROLES).optional(),
  });

export const teamStatusSchema = z.object({
  isActive: z.boolean(),
  reason: z.string().trim().max(300).optional().nullable(),
});

export type TeamMemberInput = z.output<typeof teamMemberSchema>;
export type TeamMemberUpdateInput = z.output<typeof teamMemberUpdateSchema>;
