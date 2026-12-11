import {
  createProduct,
  getInventorySummary,
  listProducts,
} from "@/server/services/stock-service";
import { productCreateSchema } from "@/lib/validations/stock";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/** GET /api/v1/admin/products?q=&onlyLowStock= */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("stock:read");

    const url = new URL(request.url);
    const products = await listProducts({
      query: url.searchParams.get("q") ?? undefined,
      onlyLowStock: url.searchParams.get("onlyLowStock") === "true",
    });
    const summary = await getInventorySummary();

    return jsonOk({ products, summary });
  }) as Promise<Response>;
}

/** POST /api/v1/admin/products */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("stock:write");

    const body = await readJson(request);
    const parsed = productCreateSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const created = await createProduct(parsed.data, {
      userId: auth.user.id,
      role: "PROFESSIONAL",
    });

    return jsonOk({ id: created.id }, 201);
  }) as Promise<Response>;
}
