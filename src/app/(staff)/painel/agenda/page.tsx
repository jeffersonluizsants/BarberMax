import { requirePagePermission } from "@/server/auth/guards";
import { listAgendaRange } from "@/server/services/appointment-service";
import { listProfessionalsForServices, listServicesForManagement } from "@/server/services/service-management";
import { getBusinessSettings } from "@/server/services/availability-service";
import { AgendaBoard, type AgendaView } from "@/components/staff/agenda-board";
import { monthGridRange, weekRange, daysBetween } from "@/domain/calendar";
import { addDaysToDateString, toLocalDateString } from "@/domain/time";
import { formatLongDate, formatShortDate } from "@/lib/format";

export const metadata = { title: "Agenda" };

export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; view?: string }>;
}) {
  await requirePagePermission("appointments:read:any");

  const settings = await getBusinessSettings();
  const params = await searchParams;

  const today = toLocalDateString(new Date(), settings.timezone);
  const reference =
    params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : today;

  const view: AgendaView =
    params.view === "week" ? "week" : params.view === "month" ? "month" : "day";

  // Intervalo conforme a visão.
  let start = reference;
  let end = reference;
  let label = formatLongDate(reference);

  if (view === "week") {
    const range = weekRange(reference);
    start = range.start;
    end = range.end;
    label = range.label;
  } else if (view === "month") {
    const range = monthGridRange(reference);
    start = range.start;
    end = range.end;
    label = range.label;
  }

  const agenda = await listAgendaRange({ start, end });

  // Dados auxiliares para os modais.
  const professionals = await listProfessionalsForServices();
  const allServices = await listServicesForManagement();
  const services = allServices
    .filter((service) => service.isActive && !service.deletedAt)
    .map((service) => ({
      id: service.id,
      name: service.name,
      durationMin: service.durationMin,
      priceCents: service.priceCents,
    }));

  const days =
    view === "day"
      ? [reference]
      : view === "week"
        ? daysBetween(start, end)
        : daysBetween(start, end);

  return (
    <AgendaBoard
      data={{
        view,
        reference,
        label,
        timezone: settings.timezone,
        days,
        appointments: agenda.appointments,
        professionals,
        services,
      }}
    />
  );
}
