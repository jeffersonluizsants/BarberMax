import { loyaltyQuerySchema } from "@/lib/validations/loyalty";
import { listLoyaltyCustomers } from "@/server/services/loyalty-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, toAppError } from "@/server/http/responses";

/** GET /api/v1/admin/loyalty/customers?q=... — carteiras para o balcão. */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("loyalty:read");

    const url = new URL(request.url);
    const parsed = loyaltyQuerySchema.safeParse({
      q: url.searchParams.get("q") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    });
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const customers = await listLoyaltyCustomers(parsed.data);
    return jsonOk({ customers });
  }) as Promise<Response>;
}
