import { redemptionRequestSchema } from "@/lib/validations/loyalty";
import { requestLoyaltyRedemption } from "@/server/services/loyalty-service";
import { requirePermission } from "@/server/auth/guards";
import { prisma } from "@/server/db/client";
import { errors } from "@/lib/errors";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/** POST /api/v1/loyalty/me/redemptions — solicita resgate. */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("loyalty:redeem:self");

    const body = await readJson(request);
    const parsed = redemptionRequestSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const customer = await prisma.customer.findUnique({
      where: { userId: auth.user.id },
      select: { id: true },
    });

    if (!customer) {
      throw errors.notFound(
        "Seu usuário ainda não está vinculado a um cadastro de cliente.",
      );
    }

    const redemption = await requestLoyaltyRedemption({
      customerId: customer.id,
      rewardId: parsed.data.rewardId,
      actorUserId: auth.user.id,
    });

    return jsonOk(
      {
        redemption,
        message: `Resgate solicitado. Código ${redemption.code}.`,
      },
      201,
    );
  }) as Promise<Response>;
}
