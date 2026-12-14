import { requireClientPage } from "@/server/auth/client-page";
import { getClientSubscriptionView } from "@/server/services/subscription-service";
import { ClientShell } from "@/components/client/client-shell";
import { SubscriptionPlans } from "@/components/client/subscription-plans";

export const metadata = { title: "Meu plano" };

export default async function SubscriptionPage() {
  const context = await requireClientPage();
  const view = await getClientSubscriptionView(context.user.id);

  return (
    <ClientShell name={context.user.name} email={context.user.email} active="plan">
      <SubscriptionPlans initial={view} />
    </ClientShell>
  );
}
