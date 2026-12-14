import { z } from "zod";
import { completionPaymentSchema } from "@/lib/validations/finance";
import { transitionAppointment } from "@/server/services/appointment-service";
import {
  assertCanManageAppointment,
  getCurrentPermissions,
  requireAuth,
} from "@/server/auth/guards";
import { hasAnyPermission, hasPermission } from "@/domain/permissions";
import { prisma } from "@/server/db/client";
import { errors } from "@/lib/errors";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/**
 * POST /api/v1/admin/appointments/[id]/transition
 *
 * Confirma, inicia, conclui, marca falta ou cancela.
 * Ao concluir, aceita `payment` com forma e se foi pago — é o que gera
 * a receita no caixa.
 *
 * Escopo: o barbeiro só altera os próprios atendimentos e não pode
 * cancelar/marcar falta (essas ações são da recepção/proprietário).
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
  useStampRewardId: z.string().uuid().optional().nullable(),
  useSubscriptionId: z.string().uuid().optional().nullable(),
});

export async function POST(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requireAuth();
    const permissions = await getCurrentPermissions();

    if (
      !hasAnyPermission(permissions, [
        "appointments:transition",
        "appointments:transition:own",
      ])
    ) {
      throw errors.forbidden();
    }

    const body = await readJson(request);
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const { id } = await context.params;

    const appointment = await prisma.appointment.findUnique({
      where: { id },
      select: { professionalId: true },
    });
    if (!appointment) throw errors.notFound("Agendamento não encontrado.");

    assertCanManageAppointment(auth, permissions, appointment.professionalId);

    // Cancelar/faltar exige a permissão ampla de transição.
    if (
      !hasPermission(permissions, "appointments:transition") &&
      (parsed.data.target === "CANCELED" || parsed.data.target === "NO_SHOW")
    ) {
      throw errors.forbidden(
        "Cancelar ou marcar falta é uma ação da recepção ou do proprietário.",
      );
    }

    // Barbeiro não registra pagamento; o valor fica a receber.
    const payment =
      parsed.data.payment && hasPermission(permissions, "finance:write")
        ? parsed.data.payment
        : null;

    const result = await transitionAppointment({
      appointmentId: id,
      target: parsed.data.target,
      actorUserId: auth.user.id,
      actorRole: auth.user.roles[0] ?? "PROFESSIONAL",
      reason: parsed.data.reason ?? null,
      payment,
      useStampRewardId: parsed.data.useStampRewardId ?? null,
      useSubscriptionId: parsed.data.useSubscriptionId ?? null,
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
