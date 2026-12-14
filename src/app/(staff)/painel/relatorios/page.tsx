import { requirePagePermission } from "@/server/auth/guards";
import { getBusinessSettings } from "@/server/services/availability-service";
import { getReportsPayload } from "@/server/services/report-service";
import { toLocalDateString } from "@/domain/time";
import { ReportsDashboard } from "@/components/staff/reports-dashboard";

export const metadata = { title: "Relatórios" };

export default async function StaffReportsPage() {
  await requirePagePermission("reports:read");

  const settings = await getBusinessSettings();
  const today = toLocalDateString(new Date(), settings.timezone);
  const from = `${today.slice(0, 7)}-01`;

  const data = await getReportsPayload({ from, to: today });

  return <ReportsDashboard initial={data} />;
}
