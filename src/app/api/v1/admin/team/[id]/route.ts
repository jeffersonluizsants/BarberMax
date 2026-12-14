import { teamMemberUpdateSchema } from "@/lib/validations/team";
import { getTeamMember, updateTeamMember } from "@/server/services/team-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/**
 * GET   /api/v1/admin/team/[id] — ficha completa do funcionário.
 * PATCH /api/v1/admin/team/[id] — atualiza cadastro, papel e serviços.
 */

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("team:read");
    const { id } = await context.params;
    const member = await getTeamMember(id);
    return jsonOk({ member });
  }) as Promise<Response>;
}

export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("team:write");

    const body = await readJson(request);
    const parsed = teamMemberUpdateSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const { id } = await context.params;
    const result = await updateTeamMember(id, parsed.data, {
      userId: auth.user.id,
      role: auth.user.roles[0] ?? "PROFESSIONAL",
    });

    return jsonOk({
      ok: true,
      temporaryPassword: result.temporaryPassword,
      message: result.temporaryPassword
        ? `Conta de acesso criada. Senha temporária: ${result.temporaryPassword}`
        : "Funcionário atualizado.",
    });
  }) as Promise<Response>;
}
