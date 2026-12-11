import { getPlatformOverview } from "@/server/services/user-admin-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk } from "@/server/http/responses";

/** GET /api/v1/admin/overview — indicadores da plataforma. */
export async function GET(): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("platform:admin");
    const overview = await getPlatformOverview();
    return jsonOk({ overview });
  }) as Promise<Response>;
}
