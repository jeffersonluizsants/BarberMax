import { logout } from "@/server/services/auth-service";
import { handleRoute, jsonOk } from "@/server/http/responses";

export async function POST(): Promise<Response> {
  return handleRoute(async () => {
    await logout();
    return jsonOk({ ok: true });
  }) as Promise<Response>;
}
