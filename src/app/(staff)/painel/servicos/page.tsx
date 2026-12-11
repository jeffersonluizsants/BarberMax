import { requirePagePermission } from "@/server/auth/guards";
import {
  listProfessionalsForServices,
  listProductsForConsumption,
  listServiceCategories,
  listServicesForManagement,
} from "@/server/services/service-management";
import { ServicesManager } from "@/components/staff/services-manager";

export const metadata = { title: "Serviços" };

export default async function ServicesPage() {
  await requirePagePermission("services:read");

  const services = await listServicesForManagement();
  const categories = await listServiceCategories();
  const professionals = await listProfessionalsForServices();
  const products = await listProductsForConsumption();

  return (
    <ServicesManager
      initialServices={services}
      meta={{ categories, professionals, products }}
    />
  );
}
