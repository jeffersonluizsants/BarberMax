import { serviceUpdateSchema } from "@/lib/validations/services";
import { deleteService, updateService } from "@/server/services/service-management";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

/** PATCH /api/v1/admin/services/[id] — edita serviço. */
export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("services:write");
    const { id } = await context.params;

    const body = await readJson(request);
    const parsed = serviceUpdateSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    await updateService(id, parsed.data, {
      userId: auth.user.id,
      role: "PROFESSIONAL",
    });

    return jsonOk({ ok: true, message: "Serviço atualizado." });
  }) as Promise<Response>;
}

/** DELETE /api/v1/admin/services/[id] — remove do catálogo. */
export async function DELETE(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("services:delete");
    const { id } = await context.params;

    const result = await deleteService(id, {
      userId: auth.user.id,
      role: "PROFESSIONAL",
    });

    return jsonOk({
      ok: true,
      message: result.deactivatedInstead
        ? "Serviço desativado. O histórico foi preservado."
        : "Serviço removido.",
    });
  }) as Promise<Response>;
}
