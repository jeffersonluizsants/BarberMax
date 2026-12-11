import { blockTimeSchema } from "@/lib/validations/appointments";
import { blockTime } from "@/server/services/appointment-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/** POST /api/v1/admin/blocks — bloqueia horário (almoço, folga, manutenção). */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("schedule:write");

    const body = await readJson(request);
    const parsed = blockTimeSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(toAppError(parsed.error));
    }

    await blockTime({
      professionalId: parsed.data.professionalId,
      startsAt: new Date(parsed.data.startsAt),
      endsAt: new Date(parsed.data.endsAt),
      reason: parsed.data.reason,
      allDay: parsed.data.allDay,
      actorUserId: auth.user.id,
    });

    return jsonOk({ ok: true, message: "Horário bloqueado." }, 201);
  }) as Promise<Response>;
}
