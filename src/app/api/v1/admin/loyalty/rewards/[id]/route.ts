import { loyaltyRewardUpdateSchema } from "@/lib/validations/loyalty";
import {
  deleteLoyaltyReward,
  updateLoyaltyReward,
} from "@/server/services/loyalty-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

/** PATCH /api/v1/admin/loyalty/rewards/[id] */
export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("loyalty:manage");

    const body = await readJson(request);
    const parsed = loyaltyRewardUpdateSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const { id } = await context.params;

    await updateLoyaltyReward(id, parsed.data, {
      userId: auth.user.id,
      role: auth.user.roles[0] ?? "PROFESSIONAL",
    });

    return jsonOk({ ok: true, message: "Recompensa atualizada." });
  }) as Promise<Response>;
}

/** DELETE /api/v1/admin/loyalty/rewards/[id] — desativa (soft delete). */
export async function DELETE(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("loyalty:manage");
    const { id } = await context.params;

    await deleteLoyaltyReward(id, {
      userId: auth.user.id,
      role: auth.user.roles[0] ?? "PROFESSIONAL",
    });

    return jsonOk({ ok: true, message: "Recompensa desativada." });
  }) as Promise<Response>;
}
