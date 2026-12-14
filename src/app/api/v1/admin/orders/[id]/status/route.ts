import { orderStatusActionSchema } from "@/lib/validations/orders";
import { processOrderStatus } from "@/server/services/store-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/v1/admin/orders/[id]/status */
export async function POST(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("orders:write");

    const body = await readJson(request);
    const parsed = orderStatusActionSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const { id } = await context.params;

    const result = await processOrderStatus(
      id,
      parsed.data.action,
      { userId: auth.user.id, role: auth.user.roles[0] ?? "PROFESSIONAL" },
      parsed.data.reason ?? null,
    );

    return jsonOk({
      ok: true,
      status: result.status,
      message: "Pedido atualizado.",
    });
  }) as Promise<Response>;
}
