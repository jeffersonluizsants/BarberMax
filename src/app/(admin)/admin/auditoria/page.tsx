import { requirePagePermission } from "@/server/auth/guards";
import { listAuditEntities, listAuditLogs } from "@/server/services/user-admin-service";
import { AuditViewer } from "@/components/admin/audit-viewer";

export const metadata = { title: "Auditoria" };

export default async function AdminAuditPage() {
  await requirePagePermission("audit:read");

  const logs = await listAuditLogs({ limit: 100 });
  const entities = await listAuditEntities();

  return <AuditViewer initialLogs={logs} entities={entities} />;
}
