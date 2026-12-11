import { serviceSchema } from "@/lib/validations/services";
import { createService, listServicesForManagement } from "@/server/services/service-management";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/** GET  /api/v1/admin/services — lista completa (inclui inativos). */
export async function GET(): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("services:read");
    const services = await listServicesForManagement();
    return jsonOk({ services });
  }) as Promise<Response>;
}

/** POST /api/v1/admin/services — cria serviço. */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("services:write");

    const body = await readJson(request);
    const parsed = serviceSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const created = await createService(parsed.data, {
      userId: auth.user.id,
      role: "PROFESSIONAL",
    });

    return jsonOk({ id: created.id }, 201);
  }) as Promise<Response>;
}
