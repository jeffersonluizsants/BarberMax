import { z } from "zod";
import { getAvailableDates } from "@/server/services/availability-service";
import { handleRoute, jsonOk, jsonError, toAppError } from "@/server/http/responses";

const querySchema = z.object({
  serviceId: z.string().uuid("Serviço inválido."),
  professionalId: z.string().uuid("Profissional inválido."),
  daysAhead: z.coerce.number().int().min(1).max(120).optional(),
});

/**
 * GET /api/v1/availability/dates
 *
 * Retorna quais dias dos próximos N têm pelo menos um horário livre.
 * Evita que a UI ofereça dias completamente lotados.
 */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const url = new URL(request.url);
    const parsed = querySchema.safeParse({
      serviceId: url.searchParams.get("serviceId"),
      professionalId: url.searchParams.get("professionalId"),
      daysAhead: url.searchParams.get("daysAhead") ?? undefined,
    });

    if (!parsed.success) {
      return jsonError(toAppError(parsed.error));
    }

    const dates = await getAvailableDates({
      serviceId: parsed.data.serviceId,
      professionalId: parsed.data.professionalId,
      daysAhead: parsed.data.daysAhead,
    });

    return jsonOk({ dates });
  }) as Promise<Response>;
}
