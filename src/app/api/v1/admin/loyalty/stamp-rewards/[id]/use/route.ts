import { stampRewardUseSchema } from "@/lib/validations/loyalty";
import { useStampReward } from "@/server/services/loyalty-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/v1/admin/loyalty/stamp-rewards/[id]/use */
export async function POST(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("loyalty:write");

    const body = await readJson(request);
    const parsed = stampRewardUseSchema.safeParse(body ?? {});
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const { id } = await context.params;

    await useStampReward({
      rewardId: id,
      appointmentId: parsed.data.appointmentId ?? null,
      notes: parsed.data.notes ?? null,
      actor: { userId: auth.user.id, role: auth.user.roles[0] ?? "PROFESSIONAL" },
    });

    return jsonOk({ ok: true, message: "Benefício registrado como utilizado." });
  }) as Promise<Response>;
}
