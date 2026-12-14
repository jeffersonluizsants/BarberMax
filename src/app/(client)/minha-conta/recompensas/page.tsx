import { requireClientPage } from "@/server/auth/client-page";
import { getWalletForUser } from "@/server/services/loyalty-service";
import { ClientShell } from "@/components/client/client-shell";
import { RewardsCatalog } from "@/components/client/rewards-catalog";

export const metadata = { title: "Minhas recompensas" };

export default async function RewardsPage() {
  const context = await requireClientPage();
  const wallet = await getWalletForUser(context.user.id);

  return (
    <ClientShell
      name={context.user.name}
      email={context.user.email}
      active="rewards"
    >
      <RewardsCatalog initial={wallet} />
    </ClientShell>
  );
}
