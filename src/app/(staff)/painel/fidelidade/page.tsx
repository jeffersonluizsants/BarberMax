import { requirePagePermission } from "@/server/auth/guards";
import { listLoyaltyCustomers } from "@/server/services/loyalty-service";
import { LoyaltyManager } from "@/components/staff/loyalty-manager";

export const metadata = { title: "Fidelidade" };

export default async function LoyaltyStaffPage() {
  await requirePagePermission("loyalty:read");
  const customers = await listLoyaltyCustomers({ limit: 50 });

  return <LoyaltyManager initial={customers} />;
}
