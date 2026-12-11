import { z } from "zod";

/** Validações do fluxo de agendamento. Compartilhadas cliente/servidor. */

/**
 * Instante ISO **com offset obrigatório** (Z ou ±hh:mm).
 *
 * Exigir o offset elimina uma ambiguidade perigosa: "2026-12-10T14:00:00"
 * sem fuso é interpretado no fuso do servidor, e na Vercel o servidor é UTC.
 * O cliente formata sempre como instante absoluto (`toISOString()`).
 */
const isoDateTime = z
  .string()
  .min(1, "Informe a data e hora.")
  .regex(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/,
    "Data e hora devem incluir o fuso horário (ISO 8601 com offset).",
  )
  .refine((value) => !Number.isNaN(new Date(value).getTime()), {
    message: "Data e hora inválidas.",
  });

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida (use AAAA-MM-DD).");

export const createAppointmentSchema = z.object({
  serviceId: z.string().uuid("Serviço inválido."),
  professionalId: z.string().uuid("Profissional inválido."),
  startsAt: isoDateTime,
  notes: z.string().max(500, "Observação muito longa.").optional().nullable(),
});

export const availabilityQuerySchema = z.object({
  serviceId: z.string().uuid("Serviço inválido."),
  professionalId: z.string().uuid("Profissional inválido."),
  date: dateOnly,
});

export const rescheduleSchema = z.object({
  startsAt: isoDateTime,
  reason: z.string().max(300).optional().nullable(),
});

export const cancelSchema = z.object({
  reason: z.string().max(300, "Motivo muito longo.").optional().nullable(),
});

export const staffCreateAppointmentSchema = createAppointmentSchema.extend({
  customerId: z.string().uuid("Cliente inválido."),
  status: z.enum(["PENDING", "CONFIRMED"]).optional().default("CONFIRMED"),
});

export const transitionSchema = z.object({
  target: z.enum([
    "CONFIRMED",
    "IN_PROGRESS",
    "COMPLETED",
    "CANCELED",
    "NO_SHOW",
  ]),
  reason: z.string().max(300).optional().nullable(),
});

export const blockTimeSchema = z
  .object({
    professionalId: z.string().uuid("Profissional inválido."),
    startsAt: isoDateTime,
    endsAt: isoDateTime,
    allDay: z.boolean().optional().default(false),
    reason: z
      .string()
      .trim()
      .min(3, "Descreva o motivo do bloqueio.")
      .max(200, "Motivo muito longo."),
  })
  .refine(
    (data) => new Date(data.endsAt).getTime() > new Date(data.startsAt).getTime(),
    { message: "O término deve ser depois do início.", path: ["endsAt"] },
  );

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type RescheduleInput = z.infer<typeof rescheduleSchema>;
export type BlockTimeInput = z.infer<typeof blockTimeSchema>;
