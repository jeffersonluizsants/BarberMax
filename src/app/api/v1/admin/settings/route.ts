import { businessSettingsSchema } from "@/lib/validations/settings";
import { getSettingsView, updateSettings } from "@/server/services/settings-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/** GET /api/v1/admin/settings — configurações da barbearia. */
export async function GET(): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("settings:read");
    const settings = await getSettingsView();
    return jsonOk({ settings });
  }) as Promise<Response>;
}

/** PATCH /api/v1/admin/settings — atualiza configurações. */
export async function PATCH(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("settings:write");

    const body = await readJson(request);
    const parsed = businessSettingsSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    await updateSettings(parsed.data, {
      userId: auth.user.id,
      role: "PROFESSIONAL",
    });

    return jsonOk({ ok: true, message: "Configurações salvas." });
  }) as Promise<Response>;
}
