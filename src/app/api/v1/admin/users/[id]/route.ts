import {
  getUserDetail,
  resetUserPassword,
  setUserRoles,
  setUserStatus,
  updateUser,
} from "@/server/services/user-admin-service";
import {
  userRolesSchema,
  userStatusSchema,
  userUpdateSchema,
} from "@/lib/validations/admin";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";
import { errors } from "@/lib/errors";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("users:read");
    const { id } = await context.params;
    const user = await getUserDetail(id);
    return jsonOk({ user });
  }) as Promise<Response>;
}

/**
 * PATCH /api/v1/admin/users/[id]
 * body: { action: "update" | "status" | "roles" | "reset-password", ... }
 */
export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("users:write");
    const { id } = await context.params;
    const actor = { userId: auth.user.id, role: "ADMIN" };

    const body = (await readJson(request)) as { action?: string } & Record<
      string,
      unknown
    >;

    if (body.action === "status") {
      await requirePermission("users:deactivate");
      const parsed = userStatusSchema.safeParse(body);
      if (!parsed.success) return jsonError(toAppError(parsed.error));

      await setUserStatus(id, parsed.data.status, actor);
      return jsonOk({ ok: true, message: "Status atualizado." });
    }

    if (body.action === "roles") {
      await requirePermission("roles:manage");
      const parsed = userRolesSchema.safeParse(body);
      if (!parsed.success) return jsonError(toAppError(parsed.error));

      await setUserRoles(id, parsed.data.roles, actor);
      return jsonOk({ ok: true, message: "Papéis atualizados." });
    }

    if (body.action === "reset-password") {
      await requirePermission("users:write");
      const result = await resetUserPassword(id, actor);
      return jsonOk({
        ok: true,
        temporaryPassword: result.temporaryPassword,
        message: "Senha temporária gerada. Anote agora: não será exibida novamente.",
      });
    }

    if (body.action === "update") {
      const parsed = userUpdateSchema.safeParse(body);
      if (!parsed.success) return jsonError(toAppError(parsed.error));

      await updateUser(id, parsed.data, actor);
      return jsonOk({ ok: true, message: "Usuário atualizado." });
    }

    throw errors.validation("Informe uma ação válida.");
  }) as Promise<Response>;
}
