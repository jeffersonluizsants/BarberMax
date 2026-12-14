import { subscriptionPaymentActionSchema } from "@/lib/validations/subscriptions";
import {
  confirmSubscriptionPayment,
  markSubscriptionPaymentOverdue,
  refundSubscriptionPayment,
} from "@/server/services/subscription-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";
import { errors } from "@/lib/errors";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/v1/admin/subscriptions/payments/[id]/pay */
export async function POST(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("subscriptions:write");

    const body = await readJson(request);
    const parsed = subscriptionPaymentActionSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const { id } = await context.params;
    const actor = { userId: auth.user.id, role: auth.user.roles[0] ?? "PROFESSIONAL" };

    if (parsed.data.action === "pay") {
      await confirmSubscriptionPayment(
        id,
        {
          method: parsed.data.method ?? null,
          paidAt: parsed.data.paidAt ?? null,
        },
        actor,
      );
      return jsonOk({ ok: true, message: "Mensalidade confirmada. Benefícios liberados." });
    }

    if (parsed.data.action === "overdue") {
      await markSubscriptionPaymentOverdue(id, actor);
      return jsonOk({ ok: true, message: "Mensalidade marcada como atrasada." });
    }

    if (!parsed.data.reason) {
      throw errors.validation("Informe o motivo do estorno.", {
        reason: ["Motivo obrigatório."],
      });
    }

    await refundSubscriptionPayment(id, parsed.data.reason, actor);
    return jsonOk({ ok: true, message: "Mensalidade estornada e benefícios suspensos." });
  }) as Promise<Response>;
}
