import { loyaltyRewardSchema } from "@/lib/validations/loyalty";
import {
  createLoyaltyReward,
  listLoyaltyRewards,
} from "@/server/services/loyalty-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/** GET /api/v1/admin/loyalty/rewards?all=1 */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("loyalty:read");
    const url = new URL(request.url);
    const includeInactive = url.searchParams.get("all") === "1";
    const rewards = await listLoyaltyRewards({ includeInactive });
    return jsonOk({ rewards });
  }) as Promise<Response>;
}

/** POST /api/v1/admin/loyalty/rewards */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("loyalty:manage");

    const body = await readJson(request);
    const parsed = loyaltyRewardSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const reward = await createLoyaltyReward(parsed.data, {
      userId: auth.user.id,
      role: auth.user.roles[0] ?? "PROFESSIONAL",
    });

    return jsonOk({ reward, message: "Recompensa criada." }, 201);
  }) as Promise<Response>;
}
