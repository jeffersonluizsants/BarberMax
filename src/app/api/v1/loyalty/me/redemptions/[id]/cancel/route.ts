import { cancelOwnRedemption } from "@/server/services/loyalty-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/v1/loyalty/me/redemptions/[id]/cancel — cliente desiste do resgate. */
export async function POST(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("loyalty:redeem:self");
    const { id } = await context.params;

    await cancelOwnRedemption({ redemptionId: id, userId: auth.user.id });

    return jsonOk({ ok: true, message: "Resgate cancelado e pontos devolvidos." });
  }) as Promise<Response>;
}
