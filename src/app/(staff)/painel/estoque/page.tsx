import { requirePagePermission } from "@/server/auth/guards";
import {
  getInventorySummary,
  getMostSoldProducts,
  getMostUsedProducts,
  listMovements,
  listProducts,
  reconcileStock,
} from "@/server/services/stock-service";
import { StockManager } from "@/components/staff/stock-manager";
import { addDaysToDateString, toLocalDateString } from "@/domain/time";

export const metadata = { title: "Estoque" };

export default async function StockPage() {
  await requirePagePermission("stock:read");

  const today = toLocalDateString(new Date(), "America/Bahia");
  const from = addDaysToDateString(today, -30);

  const products = await listProducts();
  const summary = await getInventorySummary();
  const movements = await listMovements({ limit: 60 });
  const mostUsed = await getMostUsedProducts({ from, to: today });
  const mostSold = await getMostSoldProducts({ from, to: today });
  const discrepancies = await reconcileStock();

  return (
    <StockManager
      initialProducts={products}
      initialSummary={summary}
      initialMovements={movements}
      initialReports={{ mostUsed, mostSold, discrepancies }}
    />
  );
}
