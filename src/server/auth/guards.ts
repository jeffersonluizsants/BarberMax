import "server-only";

import { redirect } from "next/navigation";
import { AppError, errors } from "@/lib/errors";
import {
  defaultHomeFor,
  hasAnyPermission,
  hasPermission,
  permissionsForRoles,
  type Permission,
  type Role,
} from "@/domain/permissions";
import { getAuthContext, type AuthContext } from "./session";

/**
 * Guards de autorização.
 *
 * Duas famílias, com semânticas diferentes:
 *  · `requireAuth` / `requirePermission` → LANÇAM erro.
 *    Use em Route Handlers (API), onde o erro vira JSON com status correto.
 *  · `requirePageAuth` / `requirePagePermission` → REDIRECIONAM.
 *    Use em Server Components. Lançar exceção em RSC produz 500, o que é
 *    péssimo para o usuário: ele deve ser levado ao login.
 *
 * O `proxy.ts` só faz redirect de UX — a barreira real é aqui, no servidor.
 */

export async function requireAuth(): Promise<AuthContext> {
  const context = await getAuthContext();
  if (!context) {
    throw errors.unauthenticated();
  }

  if (context.user.mustChangePassword) {
    throw new AppError(
      "FORBIDDEN",
      "É necessário trocar a senha antes de continuar.",
      { details: { reason: "PASSWORD_CHANGE_REQUIRED" } },
    );
  }

  return context;
}

/**
 * Autenticação que PERMITE a troca de senha pendente.
 *
 * Usada apenas pela própria rota de troca de senha. Sem esta variante, um
 * usuário com `mustChangePassword` ficaria preso: não pode usar o sistema
 * nem trocar a senha que o liberaria.
 */
export async function requireAuthAllowingPasswordChange(): Promise<AuthContext> {
  const context = await getAuthContext();
  if (!context) {
    throw errors.unauthenticated();
  }
  return context;
}

/** Exige uma ou mais permissões (todas). Para API. */
export async function requirePermission(
  required: Permission | Permission[],
): Promise<AuthContext> {
  const context = await requireAuth();
  const granted = permissionsForRoles(context.user.roles as Role[]);

  if (!hasPermission(granted, required)) {
    throw errors.forbidden();
  }

  return context;
}

/** Exige um papel específico. Usar só quando a permissão não expressar a regra. */
export async function requireRole(role: Role | Role[]): Promise<AuthContext> {
  const context = await requireAuth();
  const required = Array.isArray(role) ? role : [role];
  const userRoles = context.user.roles as Role[];

  if (!required.some((r) => userRoles.includes(r))) {
    throw errors.forbidden();
  }

  return context;
}

/**
 * Exige que o usuário seja dono do recurso OU tenha a permissão ampla.
 * Ex.: cliente só vê o próprio agendamento; staff vê qualquer um.
 */
export async function requireOwnershipOrPermission(
  isOwner: boolean,
  fallbackPermission: Permission,
): Promise<AuthContext> {
  const context = await requireAuth();

  if (isOwner) return context;

  const granted = permissionsForRoles(context.user.roles as Role[]);
  if (!hasPermission(granted, fallbackPermission)) {
    throw errors.forbidden();
  }

  return context;
}

// ─────────────────────────────────────────────────────────────────────────────
// Variantes para Server Components (redirecionam em vez de lançar)
// ─────────────────────────────────────────────────────────────────────────────

const CHANGE_PASSWORD_PATH = "/trocar-senha";

/**
 * Autenticação para páginas.
 * Sem sessão → /login. Precisa trocar senha → /trocar-senha.
 */
export async function requirePageAuth(options?: {
  /** Permite permanecer na página mesmo com troca de senha pendente. */
  allowPendingPasswordChange?: boolean;
}): Promise<AuthContext> {
  const context = await getAuthContext();

  if (!context) {
    redirect("/login");
  }

  if (context.user.mustChangePassword && !options?.allowPendingPasswordChange) {
    redirect(CHANGE_PASSWORD_PATH);
  }

  return context;
}

/** Permissão para páginas. Sem permissão → 404 (não revela a existência). */
export async function requirePagePermission(
  required: Permission | Permission[],
): Promise<AuthContext> {
  const context = await requirePageAuth();
  const granted = permissionsForRoles(context.user.roles as Role[]);

  if (!hasPermission(granted, required)) {
    // Redireciona para a área inicial do próprio usuário, não para a landing.
    redirect(defaultHomeFor(context.user.roles as Role[]));
  }

  return context;
}

/**
 * Acesso ao painel operacional: qualquer permissão de agenda serve.
 * Permite que barbeiro (own) e recepção (any) compartilhem o mesmo shell.
 */
export async function requireStaffAccess(): Promise<AuthContext> {
  const context = await requirePageAuth();
  const granted = permissionsForRoles(context.user.roles as Role[]);

  if (!hasAnyPermission(granted, ["appointments:read:any", "appointments:read:own"])) {
    redirect(defaultHomeFor(context.user.roles as Role[]));
  }

  return context;
}

/** Resumo de permissões do usuário atual — usado para renderizar a UI. */
export async function getCurrentPermissions(): Promise<Set<Permission>> {
  const context = await getAuthContext();
  if (!context) return new Set();
  return permissionsForRoles(context.user.roles as Role[]);
}

export function can(
  permissions: Set<Permission>,
  required: Permission | Permission[],
): boolean {
  return hasPermission(permissions, required);
}

// ─────────────────────────────────────────────────────────────────────────────
// Escopo de equipe
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Resolve o escopo de agenda do usuário.
 *
 * Quem tem `appointments:read:any` (proprietário, recepção, admin) vê tudo.
 * Quem só tem `appointments:read:own` (barbeiro) é FORÇADO ao próprio id —
 * mesmo que tente passar outro `professionalId` na requisição.
 *
 * Isso é autorização de dados, não só de rota: esconder o filtro na UI não
 * impediria alguém de chamar a API com outro id.
 */
export function resolveAgendaScope(
  context: AuthContext,
  permissions: Set<Permission>,
  requestedProfessionalId?: string | null,
): { professionalId: string | null; restricted: boolean } {
  if (hasPermission(permissions, "appointments:read:any")) {
    return { professionalId: requestedProfessionalId ?? null, restricted: false };
  }

  if (hasPermission(permissions, "appointments:read:own")) {
    if (!context.user.professionalId) {
      throw errors.forbidden("Sua conta não está vinculada a um profissional.");
    }
    return { professionalId: context.user.professionalId, restricted: true };
  }

  throw errors.forbidden();
}

/** Pode alterar o status deste atendimento? */
export function assertCanManageAppointment(
  context: AuthContext,
  permissions: Set<Permission>,
  appointmentProfessionalId: string,
): void {
  if (hasPermission(permissions, "appointments:transition")) return;

  if (
    hasPermission(permissions, "appointments:transition:own") &&
    context.user.professionalId === appointmentProfessionalId
  ) {
    return;
  }

  throw errors.forbidden("Você só pode alterar os próprios atendimentos.");
}
