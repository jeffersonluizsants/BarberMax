import { subscriptionRequestSchema } from "@/lib/validations/subscriptions";
import { requestSubscription } from "@/server/services/subscription-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/** POST /api/v1/subscriptions/me/request */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("subscriptions:subscribe:self");

    const body = await readJson(request);
    const parsed = subscriptionRequestSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const subscription = await requestSubscription({
      userId: auth.user.id,
      planId: parsed.data.planId,
    });

    return jsonOk(
      {
        subscription,
        message: `Assinatura ${subscription.planName} solicitada. A mensalidade será confirmada pela barbearia.`,
      },
      201,
    );
  }) as Promise<Response>;
}
