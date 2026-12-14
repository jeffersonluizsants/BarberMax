import { getLoyaltyCustomerDetail } from "@/server/services/loyalty-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/v1/admin/loyalty/customers/[id] — ficha completa de fidelidade. */
export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("loyalty:read");
    const { id } = await context.params;
    const detail = await getLoyaltyCustomerDetail(id);
    return jsonOk({ customer: detail });
  }) as Promise<Response>;
}
