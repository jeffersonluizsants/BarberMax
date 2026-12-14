import {
  getCurrentPermissions,
  requirePagePermission,
} from "@/server/auth/guards";
import { can } from "@/domain/permissions";
import { listServicesForManagement } from "@/server/services/service-management";
import { listTeam } from "@/server/services/team-service";
import { TeamManager } from "@/components/staff/team-manager";

export const metadata = { title: "Equipe" };

export default async function TeamPage() {
  await requirePagePermission("team:read");

  const permissions = await getCurrentPermissions();
  const [team, allServices] = await Promise.all([
    listTeam(),
    listServicesForManagement(),
  ]);

  const services = allServices
    .filter((service) => !service.deletedAt)
    .map((service) => ({
      id: service.id,
      name: service.name,
      isActive: service.isActive,
    }));

  return (
    <TeamManager
      initial={team}
      services={services}
      canWrite={can(permissions, "team:write")}
    />
  );
}
