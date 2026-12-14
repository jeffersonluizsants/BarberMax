import { requirePagePermission } from "@/server/auth/guards";
import { listOrders } from "@/server/services/store-service";
import { OrdersManager } from "@/components/staff/orders-manager";

export const metadata = { title: "Pedidos" };

export default async function StaffOrdersPage() {
  await requirePagePermission("orders:read");
  const orders = await listOrders({ limit: 100 });

  return <OrdersManager initial={orders} />;
}
