import { requirePagePermission } from "@/server/auth/guards";
import { listOrders } from "@/server/services/store-service";
import { OrdersManager } from "@/components/staff/orders-manager";

export const metadata = { title: "Pedidos" };

export default async function AdminOrdersPage() {
  await requirePagePermission("orders:read");
  const orders = await listOrders({ limit: 200 });

  return <OrdersManager initial={orders} />;
}
