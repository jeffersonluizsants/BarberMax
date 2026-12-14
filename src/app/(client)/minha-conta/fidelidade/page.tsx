import { requireClientPage } from "@/server/auth/client-page";
import { getWalletForUser } from "@/server/services/loyalty-service";
import { ClientShell } from "@/components/client/client-shell";
import { LoyaltyWallet } from "@/components/client/loyalty-wallet";

export const metadata = { title: "Minha fidelidade" };

export default async function LoyaltyPage() {
  const context = await requireClientPage();
  const wallet = await getWalletForUser(context.user.id);

  return (
    <ClientShell
      name={context.user.name}
      email={context.user.email}
      active="loyalty"
    >
      <LoyaltyWallet initial={wallet} />
    </ClientShell>
  );
}
