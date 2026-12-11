import { resetPasswordSchema } from "@/lib/validations/auth";
import { resetPassword } from "@/server/services/auth-service";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const body = await readJson(request);
    const parsed = resetPasswordSchema.safeParse(body);

    if (!parsed.success) {
      return jsonError(toAppError(parsed.error));
    }

    await resetPassword(parsed.data.token, parsed.data.password);

    return jsonOk({
      ok: true,
      message: "Senha redefinida. Entre novamente com a nova senha.",
    });
  }) as Promise<Response>;
}
