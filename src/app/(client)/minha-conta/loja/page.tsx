import { requireClientPage } from "@/server/auth/client-page";
import { listStoreProducts } from "@/server/services/store-service";
import { ClientShell } from "@/components/client/client-shell";
import { StoreCatalog } from "@/components/client/store-catalog";

export const metadata = { title: "Loja" };

export default async function StorePage() {
  const context = await requireClientPage();
  const products = await listStoreProducts();

  return (
    <ClientShell name={context.user.name} email={context.user.email} active="store">
      <StoreCatalog products={products} />
    </ClientShell>
  );
}
