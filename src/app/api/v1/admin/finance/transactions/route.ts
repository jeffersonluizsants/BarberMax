import {
  listFinancialCategories,
  listTransactions,
  registerExpense,
  registerIncome,
} from "@/server/services/finance-service";
import {
  expenseSchema,
  incomeSchema,
  transactionQuerySchema,
} from "@/lib/validations/finance";
import { requirePermission } from "@/server/auth/guards";
import { handleRoute, jsonOk, jsonError, readJson, toAppError } from "@/server/http/responses";
import type { FinancialStatus, FinancialType } from "@/generated/prisma/client";

/** GET /api/v1/admin/finance/transactions */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async () => {
    await requirePermission("finance:read");

    const url = new URL(request.url);
    const parsed = transactionQuerySchema.safeParse({
      type: url.searchParams.get("type") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    });

    if (!parsed.success) return jsonError(toAppError(parsed.error));

    const [transactions, categories] = await Promise.all([
      listTransactions({
        type: parsed.data.type as FinancialType | undefined,
        status: parsed.data.status as FinancialStatus | undefined,
        from: parsed.data.from,
        to: parsed.data.to,
        limit: parsed.data.limit,
      }),
      listFinancialCategories(),
    ]);

    return jsonOk({ transactions, categories });
  }) as Promise<Response>;
}

/** POST /api/v1/admin/finance/transactions — receita ou despesa manual. */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async () => {
    const auth = await requirePermission("finance:write");

    const body = (await readJson(request)) as { kind?: string };
    const kind = body.kind;

    if (kind === "expense") {
      const parsed = expenseSchema.safeParse(body);
      if (!parsed.success) return jsonError(toAppError(parsed.error));

      const created = await registerExpense(parsed.data, {
        userId: auth.user.id,
        role: "PROFESSIONAL",
      });
      return jsonOk({ id: created.id, message: "Despesa registrada." }, 201);
    }

    if (kind === "income") {
      const parsed = incomeSchema.safeParse(body);
      if (!parsed.success) return jsonError(toAppError(parsed.error));

      const created = await registerIncome(parsed.data, {
        userId: auth.user.id,
        role: "PROFESSIONAL",
      });
      return jsonOk({ id: created.id, message: "Receita registrada." }, 201);
    }

    return jsonError(
      toAppError(
        new (await import("@/lib/errors")).AppError(
          "VALIDATION_ERROR",
          "Informe `kind` como 'income' ou 'expense'.",
        ),
      ),
    );
  }) as Promise<Response>;
}
