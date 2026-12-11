import { requirePagePermission } from "@/server/auth/guards";
import { PrivacyManager } from "@/components/admin/privacy-manager";

export const metadata = { title: "Privacidade" };

export default async function AdminPrivacyPage() {
  // Anonimização é ato administrativo: exige permissão de desativação de conta.
  await requirePagePermission("users:deactivate");

  return <PrivacyManager />;
}
