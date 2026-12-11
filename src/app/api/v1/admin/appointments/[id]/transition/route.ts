import { z } from "zod";
import { completionPaymentSchema } from "@/lib/validations/finance";
import { transitionAppointment } from "@/server/services/appointment-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/**
 * POST /api/v1/admin/appointments/[id]/transition
 *
 * Confirma, inicia, conclui, marca falta ou cancela.
 * Ao concluir, aceita `payment` com forma e se foi pago — é o que gera
 * a receita no caixa.
 */
type RouteContext = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  target: z.enum([
    "CONFIRMED",
    "IN_PROGRESS",
    "COMPLETED",
    "CANCELED",
    "NO_SHOW",
  ]),
  reason: z.string().max(300).optional().nullable(),
  payment: completionPaymentSchema.optional(),
});

export async function POST(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("appointments:transition");

    const body = await readJson(request);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const { id } = await context.params;

    const result = await transitionAppointment({
      appointmentId: id,
      target: parsed.data.target,
      actorUserId: auth.user.id,
      actorRole: "PROFESSIONAL",
      reason: parsed.data.reason ?? null,
      payment: parsed.data.payment ?? null,
    });

    return jsonOk({
      ok: true,
      status: result.status,
      stockDeducted: result.deducted,
      revenueCents: result.revenueCents,
      message:
        result.status === "COMPLETED"
          ? result.revenueCents > 0
            ? `Atendimento concluído. Receita de ${(result.revenueCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} registrada.`
            : "Atendimento concluído. Pagamento pendente."
          : "Status atualizado.",
    });
  }) as Promise<Response>;
}
