import { loyaltyProgramSchema } from "@/lib/validations/loyalty";
import {
  getLoyaltyProgram,
  updateLoyaltyProgram,
} from "@/server/services/loyalty-service";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";

/** GET /api/v1/admin/loyalty/program — regras atuais. */
export async function GET(): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("loyalty:read");
    const program = await getLoyaltyProgram();
    return jsonOk({ program });
  }) as Promise<Response>;
}

/** PUT /api/v1/admin/loyalty/program — altera regras sem tocar no código. */
export async function PUT(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("loyalty:manage");

    const body = await readJson(request);
    const parsed = loyaltyProgramSchema.safeParse(body);
    if (!parsed.success) return jsonError(toAppError(parsed.error));

    await updateLoyaltyProgram(parsed.data, {
      userId: auth.user.id,
      role: auth.user.roles[0] ?? "PROFESSIONAL",
    });

    return jsonOk({ ok: true, message: "Regras de fidelidade atualizadas." });
  }) as Promise<Response>;
}
