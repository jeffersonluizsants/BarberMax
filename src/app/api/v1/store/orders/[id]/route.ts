import { getCustomerOrder } from "@/server/services/store-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/v1/store/orders/[id] */
export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("store:order:self");
    const { id } = await context.params;
    const order = await getCustomerOrder(auth.user.id, id);
    return jsonOk({ order });
  }) as Promise<Response>;
}
