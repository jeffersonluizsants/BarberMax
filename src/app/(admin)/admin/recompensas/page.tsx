import { requirePagePermission } from "@/server/auth/guards";
import { listLoyaltyRewards } from "@/server/services/loyalty-service";
import { listServicesForManagement } from "@/server/services/service-management";
import { RewardsManager } from "@/components/admin/rewards-manager";

export const metadata = { title: "Recompensas" };

export default async function AdminRewardsPage() {
  await requirePagePermission("loyalty:manage");

  const [rewards, services] = await Promise.all([
    listLoyaltyRewards({ includeInactive: true }),
    listServicesForManagement(),
  ]);

  return (
    <RewardsManager
      initial={rewards}
      services={services
        .filter((service) => !service.deletedAt)
        .map((service) => ({ id: service.id, name: service.name }))}
    />
  );
}
