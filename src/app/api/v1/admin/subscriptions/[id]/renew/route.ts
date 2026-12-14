import { renewSubscription } from "@/server/services/subscription-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/v1/admin/subscriptions/[id]/renew */
export async function POST(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("subscriptions:write");
    const { id } = await context.params;

    const period = await renewSubscription(id, {
      userId: auth.user.id,
      role: auth.user.roles[0] ?? "PROFESSIONAL",
    });

    return jsonOk({
      ok: true,
      period,
      message: `Novo período iniciado em ${period.periodStart}. Mensalidade gerada.`,
    });
  }) as Promise<Response>;
}
