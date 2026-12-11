import {
  deleteProduct,
  updateProduct,
} from "@/server/services/stock-service";
import { productUpdateSchema } from "@/lib/validations/stock";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("stock:write");
    const { id } = await context.params;

    const body = await readJson(request);
    const parsed = productUpdateSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    await updateProduct(id, parsed.data, {
      userId: auth.user.id,
      role: "PROFESSIONAL",
    });

    return jsonOk({ ok: true, message: "Produto atualizado." });
  }) as Promise<Response>;
}

export async function DELETE(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("stock:write");
    const { id } = await context.params;

    const result = await deleteProduct(id, {
      userId: auth.user.id,
      role: "PROFESSIONAL",
    });

    return jsonOk({
      ok: true,
      message: result.deactivated
        ? "Produto desativado. O histórico de movimentações foi preservado."
        : "Produto removido.",
    });
  }) as Promise<Response>;
}
