import { getAppointmentSubscriptionOptions } from "@/server/services/subscription-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/v1/admin/subscriptions/appointments/[id]/options */
export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("subscriptions:read");
    const { id } = await context.params;
    const options = await getAppointmentSubscriptionOptions(id);
    return jsonOk({ options });
  }) as Promise<Response>;
}
