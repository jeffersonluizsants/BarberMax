import { updateProfileSchema } from "@/lib/validations/auth";
import { updateProfile } from "@/server/services/auth-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

export async function PATCH(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const context = await requirePermission("profile:write");

    const body = await readJson(request);
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(toAppError(parsed.error));
    }

    await updateProfile(context.user.id, parsed.data, {
      ip: null,
      userAgent: null,
    });

    return jsonOk({ ok: true, message: "Dados atualizados." });
  }) as Promise<Response>;
}
