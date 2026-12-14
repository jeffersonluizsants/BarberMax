import { subscriptionCancelSchema } from "@/lib/validations/subscriptions";
import { cancelSubscription } from "@/server/services/subscription-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/v1/admin/subscriptions/[id]/cancel */
export async function POST(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("subscriptions:write");

    const body = await readJson(request);
    const parsed = subscriptionCancelSchema.safeParse(body ?? {});
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const { id } = await context.params;

    await cancelSubscription(id, parsed.data.reason ?? null, {
      userId: auth.user.id,
      role: auth.user.roles[0] ?? "PROFESSIONAL",
    });

    return jsonOk({ ok: true, message: "Assinatura cancelada." });
  }) as Promise<Response>;
}
