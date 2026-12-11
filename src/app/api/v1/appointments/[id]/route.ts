import { cancelSchema, rescheduleSchema } from "@/lib/validations/appointments";
import {
  cancelAppointment,
  getAppointmentForUser,
  rescheduleAppointment,
} from "@/server/services/appointment-service";
import { requireAuth, getCurrentPermissions } from "@/server/auth/guards";
import { can } from "@/domain/permissions";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/**
 * GET   /api/v1/appointments/[id] — detalhe (dono ou staff).
 * PATCH /api/v1/appointments/[id] — reagendar.
 * DELETE /api/v1/appointments/[id] — cancelar.
 */

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requireAuth();
    const permissions = await getCurrentPermissions();
    const { id } = await context.params;

    const appointment = await getAppointmentForUser({
      appointmentId: id,
      requesterUserId: auth.user.id,
      canReadAny: can(permissions, "appointments:read:any"),
    });

    return jsonOk({ appointment });
  }) as Promise<Response>;
}

export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requireAuth();
    const permissions = await getCurrentPermissions();
    const canManageAny = can(permissions, "appointments:write");

    const body = await readJson(request);
    const parsed = rescheduleSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(toAppError(parsed.error));
    }

    const { id } = await context.params;

    const appointment = await rescheduleAppointment({
      appointmentId: id,
      newStartsAt: new Date(parsed.data.startsAt),
      requesterUserId: auth.user.id,
      canManageAny,
      reason: parsed.data.reason ?? null,
    });

    return jsonOk({ appointment });
  }) as Promise<Response>;
}

export async function DELETE(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requireAuth();
    const permissions = await getCurrentPermissions();
    const canManageAny = can(permissions, "appointments:write");

    let reason: string | null = null;
    try {
      const body = await request.json();
      const parsed = cancelSchema.safeParse(body);
      if (parsed.success) reason = parsed.data.reason ?? null;
    } catch {
      // Cancelamento sem corpo é válido.
    }

    const { id } = await context.params;

    await cancelAppointment({
      appointmentId: id,
      requesterUserId: auth.user.id,
      canManageAny,
      reason,
    });

    return jsonOk({ ok: true, message: "Agendamento cancelado." });
  }) as Promise<Response>;
}
