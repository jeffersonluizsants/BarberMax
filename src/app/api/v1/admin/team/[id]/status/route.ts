import { teamStatusSchema } from "@/lib/validations/team";
import { setTeamMemberActive } from "@/server/services/team-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/**
 * POST /api/v1/admin/team/[id]/status — ativa ou desativa o funcionário.
 * Ao desativar, a conta é bloqueada e todas as sessões são revogadas.
 */

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("team:write");

    const body = await readJson(request);
    const parsed = teamStatusSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const { id } = await context.params;

    await setTeamMemberActive(
      id,
      parsed.data.isActive,
      { userId: auth.user.id, role: auth.user.roles[0] ?? "PROFESSIONAL" },
      parsed.data.reason ?? null,
    );

    return jsonOk({
      ok: true,
      message: parsed.data.isActive
        ? "Funcionário reativado."
        : "Funcionário desativado e acesso revogado.",
    });
  }) as Promise<Response>;
}
