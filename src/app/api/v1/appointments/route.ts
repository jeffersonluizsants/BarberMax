import { createAppointmentSchema } from "@/lib/validations/appointments";
import { createCustomerAppointment } from "@/server/services/appointment-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";
import { toLocalDateString } from "@/domain/time";
import { getEnv } from "@/lib/env";
import { errors } from "@/lib/errors";

/**
 * POST /api/v1/appointments — agendamento feito pelo cliente.
 *
 * O servidor NÃO confia no horário enviado: recalcula a disponibilidade
 * e só cria se o slot ainda existir.
 */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const context = await requirePermission("appointments:create:self");

    const body = await readJson(request);
    const parsed = createAppointmentSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(toAppError(parsed.error));
    }

    const startsAt = new Date(parsed.data.startsAt);

    // Rejeita datas absurdas antes de tocar no banco.
    const tz = getEnv().APP_TIMEZONE;
    const today = toLocalDateString(new Date(), tz);
    const chosenDay = toLocalDateString(startsAt, tz);
    if (chosenDay < today) {
      throw errors.validation("Não é possível agendar em uma data passada.", {
        startsAt: ["Escolha uma data a partir de hoje."],
      });
    }

    const appointment = await createCustomerAppointment({
      userId: context.user.id,
      serviceId: parsed.data.serviceId,
      professionalId: parsed.data.professionalId,
      startsAt,
      notes: parsed.data.notes ?? null,
    });

    return jsonOk({ appointment }, 201);
  }) as Promise<Response>;
}

/** GET /api/v1/appointments — próximos agendamentos do cliente autenticado. */
export async function GET(): Promise<Response> {
  return handleRoute(async () => {
    const context = await requirePermission("appointments:read:self");
    const { listCustomerAppointments } = await import(
      "@/server/services/appointment-service"
    );

    const upcoming = await listCustomerAppointments({
      userId: context.user.id,
      scope: "upcoming",
    });

    return jsonOk({ appointments: upcoming });
  }) as Promise<Response>;
}
