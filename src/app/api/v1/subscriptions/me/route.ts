import { getClientSubscriptionView } from "@/server/services/subscription-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk } from "@/server/http/responses";

/** GET /api/v1/subscriptions/me — planos, assinatura atual e histórico. */
export async function GET(): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("subscriptions:read:self");
    const view = await getClientSubscriptionView(auth.user.id);
    return jsonOk(view);
  }) as Promise<Response>;
}
