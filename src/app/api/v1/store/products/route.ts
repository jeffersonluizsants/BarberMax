import { listStoreProducts } from "@/server/services/store-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk } from "@/server/http/responses";

/** GET /api/v1/store/products — vitrine do cliente. */
export async function GET(): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("store:read:self");
    const products = await listStoreProducts();
    return jsonOk({ products });
  }) as Promise<Response>;
}
