import Link from "next/link";
import { requireClientPage } from "@/server/auth/client-page";
import { listCustomerOrders } from "@/server/services/store-service";
import { ClientShell } from "@/components/client/client-shell";
import { CustomerOrders } from "@/components/client/customer-orders";

export const metadata = { title: "Meus pedidos" };

export default async function OrdersPage() {
  const context = await requireClientPage();
  const orders = await listCustomerOrders(context.user.id);

  return (
    <ClientShell name={context.user.name} email={context.user.email} active="orders">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-display text-xl text-cream-50">Meus pedidos</h2>
        <Link
          href="/minha-conta/loja"
          className="text-sm text-brass-400 underline-offset-4 hover:underline"
        >
          Ir à loja
        </Link>
      </div>
      <CustomerOrders initial={orders} />
    </ClientShell>
  );
}
