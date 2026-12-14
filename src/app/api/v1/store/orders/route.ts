import { storeOrderSchema } from "@/lib/validations/orders";
import { listCustomerOrders, placeOrder } from "@/server/services/store-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/** GET /api/v1/store/orders — pedidos do cliente autenticado. */
export async function GET(): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("store:order:self");
    const orders = await listCustomerOrders(auth.user.id);
    return jsonOk({ orders });
  }) as Promise<Response>;
}

/** POST /api/v1/store/orders — faz um pedido. */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("store:order:self");

    const body = await readJson(request);
    const parsed = storeOrderSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const order = await placeOrder({ userId: auth.user.id, input: parsed.data });

    return jsonOk(
      {
        order,
        message: `Pedido ${order.numberLabel} recebido.`,
      },
      201,
    );
  }) as Promise<Response>;
}
