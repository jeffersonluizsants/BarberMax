import { headers } from "next/headers";
import { loginSchema } from "@/lib/validations/auth";
import { login } from "@/server/services/auth-service";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const body = await readJson(request);
    const parsed = loginSchema.safeParse(body);

    if (!parsed.success) {
      return jsonError(toAppError(parsed.error));
    }

    const headerStore = await headers();

    const result = await login(parsed.data, {
      ip: headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      userAgent: headerStore.get("user-agent"),
    });

    return jsonOk({ user: result.user, redirectTo: result.redirectTo });
  }) as Promise<Response>;
}
