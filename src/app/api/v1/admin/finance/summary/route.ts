import { periodQuerySchema } from "@/lib/validations/finance";
import { getFinanceSummary } from "@/server/services/finance-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, toAppError } from "@/server/http/responses";

/** GET /api/v1/admin/finance/summary?period=day|week|month|year */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("finance:read");

    const url = new URL(request.url);
    const parsed = periodQuerySchema.safeParse({
      period: url.searchParams.get("period") ?? undefined,
    });

    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const summary = await getFinanceSummary({ period: parsed.data.period });
    return jsonOk({ summary });
  }) as Promise<Response>;
}
