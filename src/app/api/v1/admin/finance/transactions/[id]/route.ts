import { cancelTransaction, settlePendingTransaction } from "@/server/services/finance-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";
import { errors } from "@/lib/errors";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * PATCH /api/v1/admin/finance/transactions/[id]
 * body: { action: "pay", paidAt?, method? } | { action: "cancel", reason }
 */
export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("finance:write");
    const { id } = await context.params;

    const body = (await readJson(request)) as {
      action?: string;
      paidAt?: string | null;
      method?: string | null;
      reason?: string;
    };

    if (body.action === "pay") {
      await settlePendingTransaction(
        id,
        { paidAt: body.paidAt ?? null, method: (body.method as never) ?? null },
        { userId: auth.user.id, role: "PROFESSIONAL" },
      );
      return jsonOk({ ok: true, message: "Lançamento baixado." });
    }

    if (body.action === "cancel") {
      if (!body.reason) {
        throw errors.validation("Informe o motivo do cancelamento.", {
          reason: ["Motivo obrigatório."],
        });
      }
      await cancelTransaction(id, body.reason, {
        userId: auth.user.id,
        role: "PROFESSIONAL",
      });
      return jsonOk({ ok: true, message: "Lançamento cancelado." });
    }

    throw errors.validation("Informe `action` como 'pay' ou 'cancel'.");
  }) as Promise<Response>;
}
