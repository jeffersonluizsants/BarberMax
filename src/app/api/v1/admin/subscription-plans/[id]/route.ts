import { subscriptionPlanUpdateSchema } from "@/lib/validations/subscriptions";
import {
  deleteSubscriptionPlan,
  updateSubscriptionPlan,
} from "@/server/services/subscription-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

/** PATCH /api/v1/admin/subscription-plans/[id] */
export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("subscriptions:manage");

    const body = await readJson(request);
    const parsed = subscriptionPlanUpdateSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const { id } = await context.params;

    await updateSubscriptionPlan(id, parsed.data, {
      userId: auth.user.id,
      role: auth.user.roles[0] ?? "ADMIN",
    });

    return jsonOk({ ok: true, message: "Plano atualizado." });
  }) as Promise<Response>;
}

/** DELETE /api/v1/admin/subscription-plans/[id] — desativa (soft delete). */
export async function DELETE(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("subscriptions:manage");
    const { id } = await context.params;

    await deleteSubscriptionPlan(id, {
      userId: auth.user.id,
      role: auth.user.roles[0] ?? "ADMIN",
    });

    return jsonOk({ ok: true, message: "Plano desativado." });
  }) as Promise<Response>;
}
