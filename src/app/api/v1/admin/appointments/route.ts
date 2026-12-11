import { staffCreateAppointmentSchema } from "@/lib/validations/appointments";
import { createStaffAppointment } from "@/server/services/appointment-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/**
 * POST /api/v1/admin/appointments — criação manual pela barbearia.
 *
 * Permite agendar para um cliente existente, já confirmado (o staff
 * costuma fechar pelo WhatsApp/telefone).
 */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("appointments:write");

    const body = await readJson(request);
    const parsed = staffCreateAppointmentSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(toAppError(parsed.error));
    }

    const appointment = await createStaffAppointment({
      actorUserId: auth.user.id,
      customerId: parsed.data.customerId,
      serviceId: parsed.data.serviceId,
      professionalId: parsed.data.professionalId,
      startsAt: new Date(parsed.data.startsAt),
      notes: parsed.data.notes ?? null,
      status: parsed.data.status,
    });

    return jsonOk({ appointment }, 201);
  }) as Promise<Response>;
}
