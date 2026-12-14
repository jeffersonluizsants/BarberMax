import { requirePagePermission } from "@/server/auth/guards";
import { listSubscriptions } from "@/server/services/subscription-service";
import { SubscriptionsManager } from "@/components/staff/subscriptions-manager";

export const metadata = { title: "Assinaturas" };

export default async function AdminSubscriptionsPage() {
  await requirePagePermission("subscriptions:read");
  const subscriptions = await listSubscriptions({ limit: 200 });

  return <SubscriptionsManager initial={subscriptions} />;
}
