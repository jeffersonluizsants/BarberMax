import { requirePagePermission } from "@/server/auth/guards";
import { searchCustomers } from "@/server/services/customer-service";
import { CustomersManager } from "@/components/staff/customers-manager";

export const metadata = { title: "Clientes" };

export default async function CustomersPage() {
  await requirePagePermission("customers:read");

  const customers = await searchCustomers({ limit: 50 });

  return <CustomersManager initial={customers} />;
}
