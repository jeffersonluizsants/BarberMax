import "server-only";

import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { AppError, isAppError, errors } from "@/lib/errors";

/**
 * Tradução centralizada de exceções para respostas HTTP.
 *
 * Toda Route Handler deve passar por `handleRoute`. Assim:
 *  · o formato de erro é único para toda a API
 *  · nenhum stack trace ou detalhe interno vaza para o cliente
 *  · erros do PostgreSQL são mapeados com semântica de negócio
 */

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    fieldErrors?: Record<string, string[]>;
    details?: unknown;
  };
};

export function jsonOk<T>(data: T, status = 200): NextResponse<T> {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function jsonError(error: AppError): NextResponse<ApiErrorBody> {
  return NextResponse.json<ApiErrorBody>(
    {
      error: {
        code: error.code,
        message: error.message,
        ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
        ...(error.details ? { details: error.details } : {}),
      },
    },
    { status: error.status, headers: { "Cache-Control": "no-store" } },
  );
}

/** Converte erro do Prisma/SQLSTATE em AppError com semântica de domínio. */
function mapDatabaseError(error: Prisma.PrismaClientKnownRequestError): AppError | null {
  switch (error.code) {
    case "P2002": {
      const target = Array.isArray(error.meta?.target)
        ? (error.meta?.target as string[]).join(", ")
        : String(error.meta?.target ?? "");
      return errors.conflict(
        target.includes("email")
          ? "Este e-mail já está cadastrado."
          : "Este registro já existe.",
      );
    }
    case "P2025":
      return errors.notFound();
    case "P2003":
      return new AppError(
        "CONFLICT",
        "Este registro está em uso e não pode ser removido.",
      );
    default:
      return null;
  }
}

/**
 * Detecta a violação da constraint anti-overbooking (EXCLUDE).
 * O PostgreSQL retorna o SQLSTATE 23P01 em um erro "unknown" do Prisma.
 */
function isExclusionViolation(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return (
    message.includes("appointments_no_overlap") ||
    message.includes("23p01") ||
    message.includes("exclusion constraint")
  );
}

export function toAppError(error: unknown): AppError {
  if (isAppError(error)) return error;

  if (error instanceof ZodError) {
    return errors.validationFromZod(
      error.issues.map((issue) => ({
        path: issue.path,
        message: issue.message,
      })),
    );
  }

  if (isExclusionViolation(error)) {
    return new AppError(
      "SLOT_UNAVAILABLE",
      "Este horário acabou de ser ocupado. Escolha outro, por favor.",
    );
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const mapped = mapDatabaseError(error);
    if (mapped) return mapped;
  }

  if (error instanceof Prisma.PrismaClientInitializationError) {
    console.error("[db] Falha ao conectar no banco:", error.message);
    return errors.internal("Não foi possível conectar ao banco de dados.");
  }

  if (error instanceof Prisma.PrismaClientValidationError) {
    console.error("[db] Consulta inválida:", error.message);
    return errors.internal();
  }

  console.error("[unhandled]", error);
  return errors.internal();
}

/** Envolve um handler e garante o envelope de erro padrão. */
export async function handleRoute(
  handler: () => Promise<Response>,
): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    return jsonError(toAppError(error));
  }
}

/** Lê e valida JSON do corpo. Lança VALIDATION_ERROR se malformado. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw errors.validation("Corpo da requisição inválido (JSON esperado).");
  }
}
