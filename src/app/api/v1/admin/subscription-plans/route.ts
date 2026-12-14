import { subscriptionPlanSchema } from "@/lib/validations/subscriptions";
import {
  createSubscriptionPlan,
  listSubscriptionPlans,
} from "@/server/services/subscription-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/** GET /api/v1/admin/subscription-plans?all=1 */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("subscriptions:read");
    const url = new URL(request.url);
    const plans = await listSubscriptionPlans({
      includeInactive: url.searchParams.get("all") === "1",
    });
    return jsonOk({ plans });
  }) as Promise<Response>;
}

/** POST /api/v1/admin/subscription-plans */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("subscriptions:manage");

    const body = await readJson(request);
    const parsed = subscriptionPlanSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const plan = await createSubscriptionPlan(parsed.data, {
      userId: auth.user.id,
      role: auth.user.roles[0] ?? "ADMIN",
    });

    return jsonOk({ plan, message: "Plano criado." }, 201);
  }) as Promise<Response>;
}
