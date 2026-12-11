import { customerUpdateSchema } from "@/lib/validations/customers";
import {
  anonymizeCustomer,
  getCustomerDetail,
  updateCustomer,
} from "@/server/services/customer-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/v1/admin/customers/[id] — ficha do cliente com histórico. */
export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("customers:read");
    const { id } = await context.params;
    const customer = await getCustomerDetail(id);
    return jsonOk({ customer });
  }) as Promise<Response>;
}

/** PATCH /api/v1/admin/customers/[id] — edita dados cadastrais. */
export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("customers:write");
    const { id } = await context.params;

    const body = await readJson(request);
    const parsed = customerUpdateSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    await updateCustomer(id, parsed.data, {
      userId: auth.user.id,
      role: "PROFESSIONAL",
    });

    return jsonOk({ ok: true, message: "Cliente atualizado." });
  }) as Promise<Response>;
}

/**
 * DELETE /api/v1/admin/customers/[id] — anonimiza (LGPD).
 * Não exclui fisicamente: preserva o histórico financeiro exigido por lei.
 */
export async function DELETE(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("users:deactivate");
    const { id } = await context.params;

    await anonymizeCustomer(id, {
      userId: auth.user.id,
      role: "ADMIN",
    });

    return jsonOk({
      ok: true,
      message: "Dados pessoais anonimizados. O histórico financeiro foi preservado.",
    });
  }) as Promise<Response>;
}
