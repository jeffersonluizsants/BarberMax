import { orderQuerySchema } from "@/lib/validations/orders";
import { listOrders } from "@/server/services/store-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, toAppError } from "@/server/http/responses";

/** GET /api/v1/admin/orders?status=&payment=&q= */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("orders:read");

    const url = new URL(request.url);
    const parsed = orderQuerySchema.safeParse({
      status: url.searchParams.get("status") ?? undefined,
      payment: url.searchParams.get("payment") ?? undefined,
      q: url.searchParams.get("q") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    });
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const orders = await listOrders(parsed.data);
    return jsonOk({ orders });
  }) as Promise<Response>;
}
