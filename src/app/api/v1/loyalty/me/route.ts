import { getWalletForUser } from "@/server/services/loyalty-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk } from "@/server/http/responses";

/** GET /api/v1/loyalty/me — carteira do cliente autenticado. */
export async function GET(): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("loyalty:read:self");
    const wallet = await getWalletForUser(auth.user.id);
    return jsonOk({ wallet });
  }) as Promise<Response>;
}
