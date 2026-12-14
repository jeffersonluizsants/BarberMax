import { requirePagePermission } from "@/server/auth/guards";
import { listSubscriptionPlans } from "@/server/services/subscription-service";
import { listServicesForManagement } from "@/server/services/service-management";
import { PlansManager } from "@/components/admin/plans-manager";

export const metadata = { title: "Planos de assinatura" };

export default async function AdminPlansPage() {
  await requirePagePermission("subscriptions:manage");

  const [plans, services] = await Promise.all([
    listSubscriptionPlans({ includeInactive: true }),
    listServicesForManagement(),
  ]);

  return (
    <PlansManager
      initial={plans}
      services={services
        .filter((service) => !service.deletedAt)
        .map((service) => ({ id: service.id, name: service.name }))}
    />
  );
}
