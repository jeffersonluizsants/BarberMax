import { z } from "zod";
import { getAvailability, getAvailableDates } from "@/server/services/availability-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, toAppError } from "@/server/http/responses";

const querySchema = z.object({
  serviceId: z.string().uuid(),
  professionalId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Ao reagendar, ignorar o agendamento atual no cálculo de ocupação. */
  exclude: z.string().uuid().optional(),
});

/**
 * GET /api/v1/admin/availability
 * Mesmo motor da área pública, mas autenticado e com opção de excluir um
 * agendamento do cálculo (reagendamento no mesmo horário).
 *
 * Com `?dates=true&daysAhead=N`, devolve os dias com vaga (usado por
 * formulários que precisam sugerir a próxima data disponível).
 */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("appointments:read:any");

    const url = new URL(request.url);
    const wantsDates = url.searchParams.get("dates") === "true";

    if (wantsDates) {
      const parsedDates = z
        .object({
          serviceId: z.string().uuid(),
          professionalId: z.string().uuid(),
          daysAhead: z.coerce.number().int().min(1).max(120).optional(),
        })
        .safeParse({
          serviceId: url.searchParams.get("serviceId"),
          professionalId: url.searchParams.get("professionalId"),
          daysAhead: url.searchParams.get("daysAhead") ?? undefined,
        });

      if (!parsedDates.success) return jsonError(toAppError(parsedDates.error));

      const dates = await getAvailableDates({
        serviceId: parsedDates.data.serviceId,
        professionalId: parsedDates.data.professionalId,
        daysAhead: parsedDates.data.daysAhead,
      });

      return jsonOk({ dates });
    }

    const parsed = querySchema.safeParse({
      serviceId: url.searchParams.get("serviceId"),
      professionalId: url.searchParams.get("professionalId"),
      date: url.searchParams.get("date"),
      exclude: url.searchParams.get("exclude") ?? undefined,
    });

    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const result = await getAvailability({
      serviceId: parsed.data.serviceId,
      professionalId: parsed.data.professionalId,
      date: parsed.data.date,
      excludeAppointmentId: parsed.data.exclude,
    });

    return jsonOk({
      date: result.date,
      timezone: result.timezone,
      slots: result.slots.map((slot) => ({
        startsAt: slot.startsAt.toISOString(),
        label: slot.label,
      })),
    });
  }) as Promise<Response>;
}
