import { businessHoursSchema } from "@/lib/validations/settings";
import { getHours, updateHours } from "@/server/services/settings-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/**
 * GET /api/v1/admin/hours?professionalId=...
 * PUT /api/v1/admin/hours — substitui os sete dias de um escopo.
 */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("settings:read");

    const url = new URL(request.url);
    const professionalId = url.searchParams.get("professionalId");

    const hours = await getHours(professionalId || null);
    return jsonOk(hours);
  }) as Promise<Response>;
}

export async function PUT(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("settings:write");

    const body = await readJson(request);
    const parsed = businessHoursSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    await updateHours(parsed.data, {
      userId: auth.user.id,
      role: "PROFESSIONAL",
    });

    return jsonOk({ ok: true, message: "Horários atualizados." });
  }) as Promise<Response>;
}
