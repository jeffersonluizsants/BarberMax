import {
  listProductsForConsumption,
  listProfessionalsForServices,
  listServiceCategories,
} from "@/server/services/service-management";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk } from "@/server/http/responses";

/**
 * GET /api/v1/admin/services/meta
 * Dados auxiliares do formulário de serviço: categorias, profissionais e
 * produtos disponíveis para configurar consumo de estoque.
 */
export async function GET(): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("services:write");

    const categories = await listServiceCategories();
    const professionals = await listProfessionalsForServices();
    const products = await listProductsForConsumption();

    return jsonOk({ categories, professionals, products });
  }) as Promise<Response>;
}
