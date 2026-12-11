import { requirePagePermission } from "@/server/auth/guards";
import { getAuthContext } from "@/server/auth/session";
import { redirect } from "next/navigation";
import { listUsers } from "@/server/services/user-admin-service";
import { UsersManager } from "@/components/admin/users-manager";

export const metadata = { title: "Usuários" };

export default async function AdminUsersPage() {
  await requirePagePermission("users:read");

  const context = await getAuthContext();
  if (!context) redirect("/login");

  const users = await listUsers();

  return <UsersManager initialUsers={users} currentUserId={context.user.id} />;
}
