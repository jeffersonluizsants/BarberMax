import { createUser, listUsers } from "@/server/services/user-admin-service";
import { userCreateSchema, userQuerySchema } from "@/lib/validations/admin";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/** GET /api/v1/admin/users */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("users:read");

    const url = new URL(request.url);
    const parsed = userQuerySchema.safeParse({
      q: url.searchParams.get("q") ?? undefined,
      role: url.searchParams.get("role") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
    });

    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const users = await listUsers({
      query: parsed.data.q,
      role: parsed.data.role,
      status: parsed.data.status,
    });

    return jsonOk({ users });
  }) as Promise<Response>;
}

/** POST /api/v1/admin/users — cria usuário com senha temporária. */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("users:write");

    const body = await readJson(request);
    const parsed = userCreateSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const created = await createUser(
      {
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone ?? null,
        role: parsed.data.role,
      },
      { userId: auth.user.id, role: "ADMIN" },
    );

    return jsonOk(
      {
        id: created.id,
        temporaryPassword: created.temporaryPassword,
        message: created.temporaryPassword
          ? "Usuário criado. Anote a senha temporária: ela não será exibida novamente."
          : "Usuário criado.",
      },
      201,
    );
  }) as Promise<Response>;
}
