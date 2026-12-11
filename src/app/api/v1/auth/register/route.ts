import { headers } from "next/headers";
import { registerSchema } from "@/lib/validations/auth";
import { registerClient } from "@/server/services/auth-service";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const body = await readJson(request);
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      return jsonError(toAppError(parsed.error));
    }

    const headerStore = await headers();

    const result = await registerClient(parsed.data, {
      ip: headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      userAgent: headerStore.get("user-agent"),
    });

    return jsonOk({ user: result.user, redirectTo: result.redirectTo }, 201);
  }) as Promise<Response>;
}
