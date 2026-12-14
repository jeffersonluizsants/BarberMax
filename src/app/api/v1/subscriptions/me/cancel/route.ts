import { cancelSubscription } from "@/server/services/subscription-service";
import { requirePermission } from "@/server/auth/guards";
import { prisma } from "@/server/db/client";
import { errors } from "@/lib/errors";
import { handleRoute, jsonOk } from "@/server/http/responses";

/** POST /api/v1/subscriptions/me/cancel — cliente encerra a própria assinatura. */
export async function POST(): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("subscriptions:subscribe:self");

    const customer = await prisma.customer.findUnique({
      where: { userId: auth.user.id },
      select: { id: true },
    });

    if (!customer) throw errors.notFound("Cadastro de cliente não encontrado.");

    const subscription = await prisma.customerSubscription.findFirst({
      where: {
        customerId: customer.id,
        status: { in: ["PENDING", "ACTIVE", "OVERDUE"] },
      },
      select: { id: true },
    });

    if (!subscription) {
      throw errors.notFound("Nenhuma assinatura vigente encontrada.");
    }

    await cancelSubscription(
      subscription.id,
      "Cancelada pelo cliente",
      { userId: auth.user.id, role: "CLIENT" },
    );

    return jsonOk({ ok: true, message: "Assinatura cancelada." });
  }) as Promise<Response>;
}
