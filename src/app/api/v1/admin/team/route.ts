import { teamMemberSchema } from "@/lib/validations/team";
import { createTeamMember, listTeam } from "@/server/services/team-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/**
 * GET  /api/v1/admin/team — lista a equipe com papéis e status.
 * POST /api/v1/admin/team — cadastra funcionário com login próprio.
 *
 * A senha temporária é devolvida apenas aqui, uma única vez.
 */

export async function GET(): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("team:read");
    const team = await listTeam();
    return jsonOk({ team });
  }) as Promise<Response>;
}

export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("team:write");

    const body = await readJson(request);
    const parsed = teamMemberSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const result = await createTeamMember(parsed.data, {
      userId: auth.user.id,
      role: auth.user.roles[0] ?? "PROFESSIONAL",
    });

    return jsonOk(
      {
        member: result,
        temporaryPassword: result.temporaryPassword,
        message: `Funcionário cadastrado. Senha temporária: ${result.temporaryPassword}`,
      },
      201,
    );
  }) as Promise<Response>;
}
