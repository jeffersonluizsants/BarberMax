import { listStampRewardsForAppointment } from "@/server/services/loyalty-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/v1/admin/loyalty/appointments/[id]/stamp-rewards */
export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("loyalty:read");
    const { id } = await context.params;
    const rewards = await listStampRewardsForAppointment(id);
    return jsonOk({ rewards });
  }) as Promise<Response>;
}
