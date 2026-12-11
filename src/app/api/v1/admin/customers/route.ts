import {
  createCustomer,
  searchCustomers,
} from "@/server/services/customer-service";
import { customerCreateSchema, customerSearchSchema } from "@/lib/validations/customers";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/** GET /api/v1/admin/customers?q=... — busca de clientes. */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("customers:read");

    const url = new URL(request.url);
    const parsed = customerSearchSchema.safeParse({
      q: url.searchParams.get("q") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    });

    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const customers = await searchCustomers({
      query: parsed.data.q,
      limit: parsed.data.limit,
    });

    return jsonOk({ customers });
  }) as Promise<Response>;
}

/** POST /api/v1/admin/customers — cadastra cliente de balcão. */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("customers:write");

    const body = await readJson(request);
    const parsed = customerCreateSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const created = await createCustomer(parsed.data, {
      userId: auth.user.id,
      role: "PROFESSIONAL",
    });

    return jsonOk({ id: created.id }, 201);
  }) as Promise<Response>;
}
