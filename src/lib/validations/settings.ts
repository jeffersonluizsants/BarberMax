import { z } from "zod";

const timeOfDay = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido (use HH:MM).");

export const businessHourSchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    isOpen: z.boolean(),
    openTime: timeOfDay,
    closeTime: timeOfDay,
    breakStart: timeOfDay.optional().nullable(),
    breakEnd: timeOfDay.optional().nullable(),
  })
  .superRefine((value, ctx) => {
    if (!value.isOpen) return;

    const toMinutes = (time: string): number => {
      const [h, m] = time.split(":").map(Number);
      return (h ?? 0) * 60 + (m ?? 0);
    };

    if (toMinutes(value.closeTime) <= toMinutes(value.openTime)) {
      ctx.addIssue({
        code: "custom",
        path: ["closeTime"],
        message: "O fechamento deve ser depois da abertura.",
      });
    }

    const hasBreak =
      value.breakStart != null &&
      value.breakEnd != null &&
      value.breakStart !== "" &&
      value.breakEnd !== "";

    if (hasBreak) {
      const open = toMinutes(value.openTime);
      const close = toMinutes(value.closeTime);
      const bStart = toMinutes(value.breakStart as string);
      const bEnd = toMinutes(value.breakEnd as string);

      if (bEnd <= bStart) {
        ctx.addIssue({
          code: "custom",
          path: ["breakEnd"],
          message: "O fim da pausa deve ser depois do início.",
        });
      } else if (bStart <= open || bEnd >= close) {
        ctx.addIssue({
          code: "custom",
          path: ["breakStart"],
          message: "A pausa deve ficar dentro do horário de funcionamento.",
        });
      }
    }
  });

export const businessHoursSchema = z.object({
  /** null = regra geral; uuid = exceção do profissional. */
  professionalId: z.string().uuid().nullable().optional().default(null),
  hours: z.array(businessHourSchema).length(7, "Informe os sete dias da semana."),
});

export const businessSettingsSchema = z.object({
  tradeName: z.string().trim().min(2, "Informe o nome da barbearia.").max(120),
  legalName: z.string().trim().max(160).optional().nullable(),
  document: z.string().trim().max(20).optional().nullable(),
  phone: z.string().trim().max(20).optional().nullable(),
  whatsapp: z.string().trim().max(20).optional().nullable(),
  email: z
    .string()
    .trim()
    .max(255)
    .email("E-mail inválido.")
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  addressStreet: z.string().trim().max(200).optional().nullable(),
  addressNumber: z.string().trim().max(20).optional().nullable(),
  addressComplement: z.string().trim().max(100).optional().nullable(),
  addressDistrict: z.string().trim().max(100).optional().nullable(),
  addressCity: z.string().trim().max(100).optional().nullable(),
  addressState: z.string().trim().length(2, "Use a sigla do estado (ex.: BA).").optional().nullable(),
  addressZip: z.string().trim().max(9).optional().nullable(),
  timezone: z.string().trim().min(3).max(60),
  slotGranularityMin: z.number().int().min(5).max(60),
  minLeadTimeMin: z.number().int().min(0).max(10_080),
  maxAdvanceDays: z.number().int().min(1).max(365),
  cancelMinHours: z.number().int().min(0).max(720),
  rescheduleMinHours: z.number().int().min(0).max(720),
  noShowFeeCents: z.number().int().min(0).max(10_000_000),
  orderReservationTtlHours: z.number().int().min(1).max(720).default(48),
  aboutText: z.string().trim().max(3000).optional().nullable(),
});

export type BusinessHoursInput = z.input<typeof businessHoursSchema>;
export type BusinessSettingsInput = z.input<typeof businessSettingsSchema>;
