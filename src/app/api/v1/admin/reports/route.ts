import { z } from "zod";
import {
  getDashboardAlerts,
  getLoyaltyReport,
  getServiceRevenue,
  getStoreReport,
  getSubscriptionReport,
  getTeamPerformance,
} from "@/server/services/report-service";
import { getBusinessSettings } from "@/server/services/availability-service";
import { requirePermission } from "@/server/auth/guards";
import { toLocalDateString } from "@/domain/time";
import { errors } from "@/lib/errors";
import { handleRoute, jsonOk } from "@/server/http/responses";

const querySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

/** GET /api/v1/admin/reports?from=YYYY-MM-DD&to=YYYY-MM-DD */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("reports:read");

    const url = new URL(request.url);
    const parsed = querySchema.safeParse({
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
    });
    if (!parsed.success) throw errors.validation("Período inválido.");

    const settings = await getBusinessSettings();
    const today = toLocalDateString(new Date(), settings.timezone);
    const from = parsed.data.from ?? `${today.slice(0, 7)}-01`;
    const to = parsed.data.to ?? today;

    if (from > to) throw errors.validation("A data inicial deve preceder a final.");

    const [team, loyalty, store, subscriptions, services, alerts] =
      await Promise.all([
        getTeamPerformance({ from, to }),
        getLoyaltyReport({ from, to }),
        getStoreReport({ from, to }),
        getSubscriptionReport(),
        getServiceRevenue({ from, to }),
        getDashboardAlerts(),
      ]);

    return jsonOk({
      period: { from, to },
      team,
      loyalty,
      store,
      subscriptions,
      services,
      alerts,
    });
  }) as Promise<Response>;
}
