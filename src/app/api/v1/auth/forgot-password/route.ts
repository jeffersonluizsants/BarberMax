import { forgotPasswordSchema } from "@/lib/validations/auth";
import { requestPasswordReset } from "@/server/services/auth-service";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";
import { getEnv } from "@/lib/env";

export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const body = await readJson(request);
    const parsed = forgotPasswordSchema.safeParse(body);

    if (!parsed.success) {
      return jsonError(toAppError(parsed.error));
    }

    // Resposta é sempre a mesma, exista ou não a conta.
    const result = await requestPasswordReset(parsed.data.email, {
      ip: null,
      userAgent: null,
    });

    return jsonOk({
      ok: true,
      message:
        "Se este e-mail estiver cadastrado, enviaremos as instruções de recuperação.",
      // Apenas em desenvolvimento, para permitir teste sem provedor de e-mail.
      ...(getEnv().NODE_ENV !== "production" && result.debugLink
        ? { debugLink: result.debugLink }
        : {}),
    });
  }) as Promise<Response>;
}
