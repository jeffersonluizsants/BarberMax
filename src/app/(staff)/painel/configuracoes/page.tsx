import { requirePagePermission } from "@/server/auth/guards";
import { getSettingsView } from "@/server/services/settings-service";
import { listProfessionalsForServices } from "@/server/services/service-management";
import { SettingsManager } from "@/components/staff/settings-manager";

export const metadata = { title: "Configurações" };

export default async function SettingsPage() {
  await requirePagePermission("settings:read");

  const settings = await getSettingsView();
  const professionals = await listProfessionalsForServices();

  return <SettingsManager settings={settings} professionals={professionals} />;
}
