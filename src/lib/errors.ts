/**
 * Erros de aplicação tipados.
 *
 * Regra: o serviço lança `AppError` com um `code` estável; a camada HTTP
 * traduz para status + JSON. A UI decide o que mostrar pelo `code`, nunca
 * por comparação de string de mensagem.
 */

export type ErrorCode =
  // Autenticação / autorização
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "INVALID_CREDENTIALS"
  | "ACCOUNT_INACTIVE"
  | "SESSION_EXPIRED"
  | "TOO_MANY_ATTEMPTS"
  | "INVALID_TOKEN"
  // Validação
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  // Agenda
  | "SLOT_UNAVAILABLE"
  | "OUTSIDE_BUSINESS_HOURS"
  | "LEAD_TIME_VIOLATION"
  | "ADVANCE_LIMIT_EXCEEDED"
  | "INVALID_STATE"
  | "CANCEL_WINDOW_CLOSED"
  | "RESCHEDULE_WINDOW_CLOSED"
  | "PROFESSIONAL_SERVICE_MISMATCH"
  // Estoque / financeiro
  | "STOCK_INSUFFICIENT"
  | "DUPLICATE_TRANSACTION"
  | "IMMUTABLE_RECORD"
  // Infra
  | "CONFLICT"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly fieldErrors?: Record<string, string[]>;
  readonly details?: unknown;

  constructor(
    code: ErrorCode,
    message: string,
    options?: {
      status?: number;
      fieldErrors?: Record<string, string[]>;
      details?: unknown;
    },
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = options?.status ?? STATUS_BY_CODE[code] ?? 400;
    this.fieldErrors = options?.fieldErrors;
    this.details = options?.details;
  }
}

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  INVALID_CREDENTIALS: 401,
  ACCOUNT_INACTIVE: 403,
  SESSION_EXPIRED: 401,
  TOO_MANY_ATTEMPTS: 429,
  INVALID_TOKEN: 400,
  VALIDATION_ERROR: 422,
  NOT_FOUND: 404,
  SLOT_UNAVAILABLE: 409,
  OUTSIDE_BUSINESS_HOURS: 409,
  LEAD_TIME_VIOLATION: 409,
  ADVANCE_LIMIT_EXCEEDED: 409,
  INVALID_STATE: 409,
  CANCEL_WINDOW_CLOSED: 409,
  RESCHEDULE_WINDOW_CLOSED: 409,
  PROFESSIONAL_SERVICE_MISMATCH: 409,
  STOCK_INSUFFICIENT: 422,
  DUPLICATE_TRANSACTION: 409,
  IMMUTABLE_RECORD: 409,
  CONFLICT: 409,
  INTERNAL_ERROR: 500,
};

/** Atalhos legíveis para os casos mais usados. */
export const errors = {
  unauthenticated: (msg = "Você precisa entrar para continuar.") =>
    new AppError("UNAUTHENTICATED", msg),
  forbidden: (msg = "Você não tem permissão para esta ação.") =>
    new AppError("FORBIDDEN", msg),
  notFound: (msg = "Registro não encontrado.") => new AppError("NOT_FOUND", msg),
  validation: (
    msg = "Dados inválidos.",
    fieldErrors?: Record<string, string[]>,
  ) => new AppError("VALIDATION_ERROR", msg, { fieldErrors }),
  validationFromZod: (issues: { path: PropertyKey[]; message: string }[]) => {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of issues) {
      const key = issue.path.map(String).join(".") || "_root";
      (fieldErrors[key] ??= []).push(issue.message);
    }
    return new AppError("VALIDATION_ERROR", "Verifique os campos destacados.", {
      fieldErrors,
    });
  },
  conflict: (msg: string) => new AppError("CONFLICT", msg),
  internal: (msg = "Erro interno. Tente novamente.") =>
    new AppError("INTERNAL_ERROR", msg),
} as const;

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
