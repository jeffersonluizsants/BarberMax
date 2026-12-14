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
  "appointments:read:own": "Ver a própria agenda como profissional",
  "appointments:read:any": "Ver a agenda de qualquer cliente",
  "appointments:write": "Criar e editar agendamentos de terceiros",
  "appointments:transition": "Confirmar, concluir, marcar falta ou bloquear",
  "appointments:transition:own": "Concluir os próprios atendimentos",
  "schedule:write": "Configurar horários de funcionamento e bloqueios",

  // Equipe
  "team:read": "Consultar a equipe e o desempenho",
  "team:write": "Cadastrar, editar e desativar funcionários",
  "orders:read": "Consultar pedidos da loja",
  "orders:write": "Processar pedidos, pagamentos e entregas",
  "store:read:self": "Ver a loja de produtos",
  "store:order:self": "Comprar e acompanhar os próprios pedidos",

  // Fidelidade
  "loyalty:read:self": "Ver a própria carteira de pontos e selos",
  "loyalty:redeem:self": "Resgatar recompensas com os próprios pontos",
  "loyalty:read": "Consultar a fidelidade de qualquer cliente",
  "loyalty:write": "Validar resgates e benefícios do cartão",
  "loyalty:manage": "Configurar pontos, metas e catálogo de recompensas",

  // Assinaturas
  "subscriptions:read:self": "Ver planos e a própria assinatura",
  "subscriptions:subscribe:self": "Solicitar assinatura e cancelar a própria",
  "subscriptions:read": "Consultar assinantes, uso e mensalidades",
  "subscriptions:write": "Confirmar mensalidades, renovar e cancelar assinaturas",
  "subscriptions:manage": "Criar e editar planos de assinatura",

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

  // Relatórios
  "reports:read": "Consultar relatórios e indicadores",

  // Administração da plataforma
  "users:read": "Consultar todos os usuários",  "users:write": "Criar e editar usuários",
  "users:deactivate": "Desativar e reativar contas",
  "roles:manage": "Gerenciar permissões",
  "audit:read": "Consultar auditoria",
  "platform:admin": "Acesso administrativo total",
} as const;

export type Permission = keyof typeof PERMISSIONS;

export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export type Role =
  | "CLIENT"
  | "BARBER"
  | "RECEPTIONIST"
  | "PROFESSIONAL"
  | "ADMIN";

export const ROLES: Record<Role, { name: string; description: string }> = {
  CLIENT: {
    name: "Cliente",
    description: "Agenda serviços e acompanha o próprio histórico.",
  },
  BARBER: {
    name: "Barbeiro",
    description: "Profissional com login próprio: vê e conclui a própria agenda.",
  },
  RECEPTIONIST: {
    name: "Recepcionista",
    description: "Opera a agenda e o atendimento, sem acesso ao financeiro.",
  },
  PROFESSIONAL: {
    name: "Proprietário",
    description: "Administra a operação completa da barbearia.",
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
    "loyalty:read:self",
    "loyalty:redeem:self",
    "store:read:self",
    "store:order:self",
    "subscriptions:read:self",
    "subscriptions:subscribe:self",
  ],

  /**
   * Barbeiro: enxerga só a própria agenda e conclui os próprios atendimentos.
   * Não vê financeiro, configurações, equipe nem dados de outros barbeiros.
   */
  BARBER: [
    "profile:read",
    "profile:write",
    "services:read",
    "appointments:read:own",
    "appointments:transition:own",
    "customers:read",
    "loyalty:read",
    "subscriptions:read",
  ],

  /**
   * Recepcionista: opera a agenda e o cadastro, mas sem financeiro,
   * configurações ou gestão de equipe.
   */
  RECEPTIONIST: [
    "profile:read",
    "profile:write",
    "services:read",
    "appointments:read:any",
    "appointments:write",
    "appointments:transition",
    "customers:read",
    "customers:write",
    "stock:read",
    "orders:read",
    "orders:write",
    "loyalty:read",
    "loyalty:write",
    "subscriptions:read",
    "subscriptions:write",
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
    "appointments:read:own",
    "appointments:transition:own",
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
    "reports:read",
    "team:read",
    "team:write",
    "orders:read",
    "orders:write",
    "loyalty:read",
    "loyalty:write",
    "subscriptions:read",
    "subscriptions:write",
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

/** Satisfaz se o usuário tiver QUALQUER uma das permissões listadas. */
export function hasAnyPermission(
  userPermissions: Iterable<Permission>,
  required: Permission[],
): boolean {
  const set =
    userPermissions instanceof Set
      ? userPermissions
      : new Set(userPermissions);
  return required.some((permission) => set.has(permission));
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
  if (roles.includes("BARBER")) return "/painel/agenda";
  if (roles.includes("RECEPTIONIST")) return "/painel/agenda";
  return "/minha-conta";
}

/** Papéis que operam a barbearia (acessam o shell do painel). */
export const STAFF_ROLES: Role[] = [
  "PROFESSIONAL",
  "BARBER",
  "RECEPTIONIST",
  "ADMIN",
];

/** Permissões que dão acesso ao painel operacional. */
export const STAFF_ACCESS_PERMISSIONS: Permission[] = [
  "appointments:read:any",
  "appointments:read:own",
];
