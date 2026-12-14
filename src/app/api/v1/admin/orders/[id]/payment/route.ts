import { orderPaymentActionSchema } from "@/lib/validations/orders";
import {
  confirmOrderPayment,
  markOrderPaymentOverdue,
  refundOrderPayment,
} from "@/server/services/store-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";
import { errors } from "@/lib/errors";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/v1/admin/orders/[id]/payment */
export async function POST(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("orders:write");

    const body = await readJson(request);
    const parsed = orderPaymentActionSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const { id } = await context.params;
    const actor = { userId: auth.user.id, role: auth.user.roles[0] ?? "PROFESSIONAL" };

    if (parsed.data.action === "pay") {
      const result = await confirmOrderPayment(
        id,
        {
          method: parsed.data.method ?? null,
          receivedCents: parsed.data.receivedCents ?? null,
          paidAt: parsed.data.paidAt ?? null,
        },
        actor,
      );

      return jsonOk({
        ok: true,
        amountCents: result.amountCents,
        message: "Pagamento confirmado e receita registrada.",
      });
    }

    if (parsed.data.action === "refund") {
      if (!parsed.data.reason) {
        throw errors.validation("Informe o motivo do estorno.", {
          reason: ["Motivo obrigatório."],
        });
      }

      await refundOrderPayment(id, parsed.data.reason, actor);
      return jsonOk({
        ok: true,
        message: "Pagamento estornado e receita cancelada.",
      });
    }

    await markOrderPaymentOverdue(id, actor);
    return jsonOk({ ok: true, message: "Pagamento marcado como atrasado." });
  }) as Promise<Response>;
}
