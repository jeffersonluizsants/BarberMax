import {
  getMostSoldProducts,
  getMostUsedProducts,
  reconcileStock,
} from "@/server/services/stock-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk } from "@/server/http/responses";
import { toLocalDateString, addDaysToDateString } from "@/domain/time";

/**
 * GET /api/v1/admin/stock/reports?from=&to=
 * Produtos mais usados, mais vendidos e reconciliação do ledger.
 */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("stock:read");

    const url = new URL(request.url);
    const today = toLocalDateString(new Date(), "America/Bahia");
    const from = url.searchParams.get("from") ?? addDaysToDateString(today, -30);
    const to = url.searchParams.get("to") ?? today;

    const [mostUsed, mostSold, discrepancies] = await Promise.all([
      getMostUsedProducts({ from, to }),
      getMostSoldProducts({ from, to }),
      reconcileStock(),
    ]);

    return jsonOk({ from, to, mostUsed, mostSold, discrepancies });
  }) as Promise<Response>;
}
