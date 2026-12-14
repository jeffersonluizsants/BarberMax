import { requireClientPage } from "@/server/auth/client-page";
import { getWalletForUser } from "@/server/services/loyalty-service";
import { ClientShell } from "@/components/client/client-shell";
import { StampCard } from "@/components/client/stamp-card";

export const metadata = { title: "Meu cartão fidelidade" };

export default async function StampCardPage() {
  const context = await requireClientPage();
  const wallet = await getWalletForUser(context.user.id);

  return (
    <ClientShell
      name={context.user.name}
      email={context.user.email}
      active="stamp"
    >
      <StampCard wallet={wallet} />
    </ClientShell>
  );
}
