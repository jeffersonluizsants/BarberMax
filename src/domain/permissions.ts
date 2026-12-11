/**
 * RBAC — fonte única de verdade para permissões.
 *
 * Estas constantes alimentam:
 *  · o seed do banco (roles/permissions/role_permissions)
 *  · a checagem no servidor (withAuth)
 *  · a renderização condicional de menus na UI
 *
 * Regra fundamental: permissões são verificadas SEMPRE no servidor. A UI apenas
 * esconde o que o usuário não pode fazer — esconder não é proteger.
 */

export const PERMISSIONS = {
  // Conta própria
  "profile:read": "Ver o próprio perfil",
  "profile:write": "Editar o próprio perfil",

  // Catálogo
  "services:read": "Consultar serviços",
  "services:write": "Criar e editar serviços",
  "services:delete": "Desativar/excluir serviços",

  // Agenda
  "appointments:read:self": "Ver os próprios agendamentos",
  "appointments:create:self": "Agendar para si",
  "appointments:cancel:self": "Cancelar o próprio agendamento",
  "appointments:read:any": "Ver a agenda de qualquer cliente",
  "appointments:write": "Criar e editar agendamentos de terceiros",
  "appointments:transition": "Confirmar, concluir, marcar falta ou bloquear",
  "schedule:write": "Configurar horários de funcionamento e bloqueios",

  // Clientes
  "customers:read": "Consultar clientes",
  "customers:write": "Criar e editar clientes",

  // Estoque
  "stock:read": "Consultar estoque",
  "stock:write": "Movimentar estoque e cadastrar produtos",

  // Financeiro
  "finance:read": "Consultar indicadores e lançamentos",
  "finance:write": "Lançar receitas e despesas",

  // Configurações da barbearia
  "settings:read": "Ver configurações da barbearia",
  "settings:write": "Editar configurações da barbearia",

  // Administração da plataforma
  "users:read": "Consultar todos os usuários",
  "users:write": "Criar e editar usuários",
  "users:deactivate": "Desativar e reativar contas",
  "roles:manage": "Gerenciar permissões",
  "audit:read": "Consultar auditoria",
  "platform:admin": "Acesso administrativo total",
} as const;

export type Permission = keyof typeof PERMISSIONS;

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export type Role = "CLIENT" | "PROFESSIONAL" | "ADMIN";

export const ROLES: Record<Role, { name: string; description: string }> = {
  CLIENT: {
    name: "Cliente",
    description: "Agenda serviços e acompanha o próprio histórico.",
  },
  PROFESSIONAL: {
    name: "Profissional",
    description: "Administra a operação da barbearia.",
  },
  ADMIN: {
    name: "Administrador",
    description: "Acesso total à plataforma e à administração de usuários.",
  },
};

/**
 * Permissões por papel.
 *
 * Nota deliberada: PROFESSIONAL NÃO recebe `users:*`, `roles:manage`,
 * `audit:read` global nem `platform:admin`. Isso implementa a regra
 * "o profissional não pode alterar as permissões do administrador master".
 */
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  CLIENT: [
    "profile:read",
    "profile:write",
    "services:read",
    "appointments:read:self",
    "appointments:create:self",
    "appointments:cancel:self",
  ],

  PROFESSIONAL: [
    "profile:read",
    "profile:write",
    "services:read",
    "services:write",
    "services:delete",
    "appointments:read:self",
    "appointments:create:self",
    "appointments:cancel:self",
    "appointments:read:any",
    "appointments:write",
    "appointments:transition",
    "schedule:write",
    "customers:read",
    "customers:write",
    "stock:read",
    "stock:write",
    "finance:read",
    "finance:write",
    "settings:read",
    "settings:write",
  ],

  ADMIN: ALL_PERMISSIONS,
};

/** Um usuário pode ter vários papéis; a permissão é a união deles. */
export function permissionsForRoles(roles: Role[]): Set<Permission> {
  const result = new Set<Permission>();
  for (const role of roles) {
    for (const permission of ROLE_PERMISSIONS[role] ?? []) {
      result.add(permission);
    }
  }
  return result;
}

export function hasPermission(
  userPermissions: Iterable<Permission>,
  required: Permission | Permission[],
): boolean {
  const set =
    userPermissions instanceof Set
      ? userPermissions
      : new Set(userPermissions);

  const requiredList = Array.isArray(required) ? required : [required];
  return requiredList.every((permission) => set.has(permission));
}

/**
 * Alias seguro para uso na UI/servidor.
 * Recebe um conjunto de permissões já resolvido (nunca um papel cru).
 */
export const can = hasPermission;

/** Permissão que define o "lar" de cada papel após o login. */
export function defaultHomeFor(roles: Role[]): string {
  if (roles.includes("ADMIN")) return "/admin";
  if (roles.includes("PROFESSIONAL")) return "/painel";
  return "/minha-conta";
}
