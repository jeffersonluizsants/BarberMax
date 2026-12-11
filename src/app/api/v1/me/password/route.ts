import { changePasswordSchema } from "@/lib/validations/auth";
import { changePassword } from "@/server/services/auth-service";
import { requireAuthAllowingPasswordChange } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const context = await requireAuthAllowingPasswordChange();

    const body = await readJson(request);
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(toAppError(parsed.error));
    }

    await changePassword(context.user.id, parsed.data, {
      ip: null,
      userAgent: null,
    });

    return jsonOk({
      ok: true,
      message: "Senha alterada. Entre novamente com a nova senha.",
      redirectTo: "/login",
    });
  }) as Promise<Response>;
}
