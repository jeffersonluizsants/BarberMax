import { listMovements, registerMovement } from "@/server/services/stock-service";
import { movementQuerySchema, movementSchema } from "@/lib/validations/stock";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";
import type { StockMovementType } from "@/generated/prisma/client";

/** GET /api/v1/admin/stock/movements */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("stock:read");

    const url = new URL(request.url);
    const parsed = movementQuerySchema.safeParse({
      productId: url.searchParams.get("productId") ?? undefined,
      type: url.searchParams.get("type") ?? undefined,
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    });

    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const movements = await listMovements({
      productId: parsed.data.productId,
      type: parsed.data.type as StockMovementType | undefined,
      from: parsed.data.from,
      to: parsed.data.to,
      limit: parsed.data.limit,
    });

    return jsonOk({ movements });
  }) as Promise<Response>;
}

/** POST /api/v1/admin/stock/movements */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("stock:write");

    const body = await readJson(request);
    const parsed = movementSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const result = await registerMovement(parsed.data, {
      userId: auth.user.id,
      role: "PROFESSIONAL",
    });

    return jsonOk(
      {
        ok: true,
        movementId: result.movementId,
        newStock: result.newStock,
        message: "Movimentação registrada.",
      },
      201,
    );
  }) as Promise<Response>;
}
