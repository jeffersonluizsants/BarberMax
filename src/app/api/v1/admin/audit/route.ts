import { listAuditEntities, listAuditLogs } from "@/server/services/user-admin-service";
import { auditQuerySchema } from "@/lib/validations/admin";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, toAppError } from "@/server/http/responses";

/** GET /api/v1/admin/audit */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("audit:read");

    const url = new URL(request.url);
    const parsed = auditQuerySchema.safeParse({
      action: url.searchParams.get("action") ?? undefined,
      entity: url.searchParams.get("entity") ?? undefined,
      actorId: url.searchParams.get("actorId") ?? undefined,
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    });

    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const [logs, entities] = await Promise.all([
      listAuditLogs({
        action: parsed.data.action,
        entity: parsed.data.entity,
        actorId: parsed.data.actorId,
        from: parsed.data.from,
        to: parsed.data.to,
        limit: parsed.data.limit,
      }),
      listAuditEntities(),
    ]);

    return jsonOk({ logs, entities });
  }) as Promise<Response>;
}
