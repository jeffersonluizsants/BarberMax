import { deliverLoyaltyRedemption } from "@/server/services/loyalty-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/v1/admin/loyalty/redemptions/[id]/deliver */
export async function POST(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("loyalty:write");
    const { id } = await context.params;

    await deliverLoyaltyRedemption({
      redemptionId: id,
      actor: { userId: auth.user.id, role: auth.user.roles[0] ?? "PROFESSIONAL" },
    });

    return jsonOk({ ok: true, message: "Resgate entregue ao cliente." });
  }) as Promise<Response>;
}
