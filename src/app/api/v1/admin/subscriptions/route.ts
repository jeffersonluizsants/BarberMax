import { subscriptionQuerySchema } from "@/lib/validations/subscriptions";
import { listSubscriptions } from "@/server/services/subscription-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, toAppError } from "@/server/http/responses";

/** GET /api/v1/admin/subscriptions?status=&q= */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("subscriptions:read");

    const url = new URL(request.url);
    const parsed = subscriptionQuerySchema.safeParse({
      status: url.searchParams.get("status") ?? undefined,
      q: url.searchParams.get("q") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    });
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const subscriptions = await listSubscriptions(parsed.data);
    return jsonOk({ subscriptions });
  }) as Promise<Response>;
}
