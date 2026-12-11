import { availabilityQuerySchema } from "@/lib/validations/appointments";
import { getAvailability } from "@/server/services/availability-service";
import { handleRoute, jsonOk, jsonError, toAppError } from "@/server/http/responses";

/**
 * GET /api/v1/availability?serviceId=&professionalId=&date=AAAA-MM-DD
 *
 * Endpoint público: o cliente vê os horários livres antes de ter conta.
 * Não expõe dados de outros clientes — apenas os slots.
 */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const url = new URL(request.url);
    const parsed = availabilityQuerySchema.safeParse({
      serviceId: url.searchParams.get("serviceId"),
      professionalId: url.searchParams.get("professionalId"),
      date: url.searchParams.get("date"),
    });

    if (!parsed.success) {
      return jsonError(toAppError(parsed.error));
    }

    const result = await getAvailability({
      serviceId: parsed.data.serviceId,
      professionalId: parsed.data.professionalId,
      date: parsed.data.date,
    });

    return jsonOk({
      date: result.date,
      timezone: result.timezone,
      service: result.service,
      slots: result.slots.map((slot) => ({
        startsAt: slot.startsAt.toISOString(),
        endsAt: slot.endsAt.toISOString(),
        label: slot.label,
      })),
    });
  }) as Promise<Response>;
}
