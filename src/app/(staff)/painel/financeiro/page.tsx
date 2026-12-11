import { requirePagePermission } from "@/server/auth/guards";
import {
  getFinanceSummary,
  listFinancialCategories,
  listTransactions,
} from "@/server/services/finance-service";
import { FinanceDashboard } from "@/components/staff/finance-dashboard";

export const metadata = { title: "Financeiro" };

export default async function FinancePage() {
  await requirePagePermission("finance:read");

  const summary = await getFinanceSummary({ period: "month" });
  const transactions = await listTransactions({ limit: 60 });
  const categories = await listFinancialCategories();

  return (
    <FinanceDashboard
      initialSummary={summary}
      initialTransactions={transactions}
      initialCategories={categories}
    />
  );
}
