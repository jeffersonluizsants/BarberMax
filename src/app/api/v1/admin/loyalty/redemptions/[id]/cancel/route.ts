import { redemptionActionSchema } from "@/lib/validations/loyalty";
import { cancelLoyaltyRedemption } from "@/server/services/loyalty-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/v1/admin/loyalty/redemptions/[id]/cancel — devolve os pontos. */
export async function POST(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("loyalty:write");

    const body = await readJson(request);
    const parsed = redemptionActionSchema.safeParse(body ?? {});
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const { id } = await context.params;

    await cancelLoyaltyRedemption({
      redemptionId: id,
      reason: parsed.data.reason ?? null,
      actor: { userId: auth.user.id, role: auth.user.roles[0] ?? "PROFESSIONAL" },
    });

    return jsonOk({ ok: true, message: "Resgate cancelado e pontos devolvidos." });
  }) as Promise<Response>;
}
