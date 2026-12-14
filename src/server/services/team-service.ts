import "server-only";

import { prisma } from "@/server/db/client";
import { AppError, errors } from "@/lib/errors";
import { hashPassword } from "@/server/auth/password";
import { generateTemporaryPassword } from "@/server/auth/temp-password";
import { writeAuditLog } from "@/server/audit/log";
import { ROLES, type Role } from "@/domain/permissions";
import { TEAM_ROLES, type TeamRole } from "@/lib/validations/team";

/**
 * Gestão de equipe e permissões.
 *
 * Um funcionário é a união de duas entidades que já existiam:
 *  · `Professional` — quem executa o serviço, aparece na agenda e no catálogo
 *  · `User`         — a conta de login, com papel e permissões próprios
 *
 * Não criamos uma tabela "Employees": seria duplicar `professionals` e
 * `business_hours`. A escala continua em `business_hours` (por profissional),
 * editada pela rota já existente de horários.
 *
 * Proteções:
 *  · ninguém desativa a própria conta;
 *  · ninguém altera os próprios papéis por aqui;
 *  · contas ADMIN não são editáveis neste módulo (use a área de administração);
 *  · a senha temporária é revelada uma única vez e nunca fica em texto no banco.
 */

export type TeamMemberRow = {
  id: string;
  userId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  displayName: string;
  specialty: string | null;
  cpf: string | null;
  hireDate: string | null;
  isActive: boolean;
  acceptsOnlineBooking: boolean;
  commissionPercentBps: number;
  color: string;
  photoUrl: string | null;
  roles: Role[];
  roleLabel: string;
  userStatus: string | null;
  lastLoginAt: string | null;
  servicesCount: number;
  hasAccount: boolean;
};

export type TeamMemberDetail = TeamMemberRow & {
  bio: string | null;
  address: string | null;
  serviceIds: string[];
  hours: {
    weekday: number;
    isOpen: boolean;
    openTime: string;
    closeTime: string;
    breakStart: string | null;
    breakEnd: string | null;
  }[];
};

function normalizeCpf(value: string | null | undefined): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length !== 11) {
    throw errors.validation("CPF inválido.", { cpf: ["Informe os 11 dígitos."] });
  }
  return digits;
}

/** Aceita máscara e normaliza para dígitos com DDI (55...). */
function normalizePhone(value: string | null | undefined): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    return digits;
  }
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  throw errors.validation("Telefone inválido.", {
    phone: ["Informe DDD + número."],
  });
}

function roleLabelFor(roles: Role[]): string {
  const primary = TEAM_ROLES.find((role) => roles.includes(role)) ?? roles[0];
  return primary ? (ROLES[primary]?.name ?? primary) : "Sem perfil";
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  return new Date(`${value}T00:00:00.000Z`);
}

const DEFAULT_HOURS = [
  { weekday: 0, isOpen: false, openTime: "09:00", closeTime: "19:00" },
  { weekday: 1, isOpen: true, openTime: "09:00", closeTime: "19:00" },
  { weekday: 2, isOpen: true, openTime: "09:00", closeTime: "19:00" },
  { weekday: 3, isOpen: true, openTime: "09:00", closeTime: "19:00" },
  { weekday: 4, isOpen: true, openTime: "09:00", closeTime: "19:00" },
  { weekday: 5, isOpen: true, openTime: "09:00", closeTime: "20:00" },
  { weekday: 6, isOpen: true, openTime: "08:00", closeTime: "18:00" },
];

export async function listTeam(): Promise<TeamMemberRow[]> {
  const rows = await prisma.professional.findMany({
    select: {
      id: true,
      userId: true,
      displayName: true,
      specialty: true,
      cpf: true,
      phone: true,
      hireDate: true,
      isActive: true,
      acceptsOnlineBooking: true,
      commissionPercentBps: true,
      color: true,
      photoUrl: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          status: true,
          lastLoginAt: true,
          roles: { select: { role: { select: { code: true } } } },
        },
      },
      _count: { select: { services: true } },
    },
    orderBy: [{ isActive: "desc" }, { displayName: "asc" }],
  });

  return rows.map((row) => {
    const roles = (row.user?.roles.map((r) => r.role.code) ?? []) as Role[];
    return {
      id: row.id,
      userId: row.userId,
      name: row.user?.name ?? row.displayName,
      email: row.user?.email ?? null,
      phone: row.phone ?? row.user?.phone ?? null,
      displayName: row.displayName,
      specialty: row.specialty,
      cpf: row.cpf,
      hireDate: row.hireDate?.toISOString().slice(0, 10) ?? null,
      isActive: row.isActive,
      acceptsOnlineBooking: row.acceptsOnlineBooking,
      commissionPercentBps: row.commissionPercentBps,
      color: row.color,
      photoUrl: row.photoUrl,
      roles,
      roleLabel: roleLabelFor(roles),
      userStatus: row.user?.status ?? null,
      lastLoginAt: row.user?.lastLoginAt?.toISOString() ?? null,
      servicesCount: row._count.services,
      hasAccount: Boolean(row.userId),
    };
  });
}

export async function getTeamMember(
  professionalId: string,
): Promise<TeamMemberDetail> {
  const row = await prisma.professional.findUnique({
    where: { id: professionalId },
    select: {
      id: true,
      userId: true,
      displayName: true,
      bio: true,
      photoUrl: true,
      color: true,
      isActive: true,
      cpf: true,
      phone: true,
      specialty: true,
      address: true,
      hireDate: true,
      acceptsOnlineBooking: true,
      commissionPercentBps: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          status: true,
          lastLoginAt: true,
          roles: { select: { role: { select: { code: true } } } },
        },
      },
      services: { select: { serviceId: true } },
      businessHours: {
        select: {
          weekday: true,
          isOpen: true,
          openTime: true,
          closeTime: true,
          breakStart: true,
          breakEnd: true,
        },
        orderBy: { weekday: "asc" },
      },
      _count: { select: { services: true } },
    },
  });

  if (!row) throw errors.notFound("Funcionário não encontrado.");

  const roles = (row.user?.roles.map((r) => r.role.code) ?? []) as Role[];
  const byWeekday = new Map(row.businessHours.map((h) => [h.weekday, h]));

  return {
    id: row.id,
    userId: row.userId,
    name: row.user?.name ?? row.displayName,
    email: row.user?.email ?? null,
    phone: row.phone ?? row.user?.phone ?? null,
    displayName: row.displayName,
    specialty: row.specialty,
    cpf: row.cpf ? maskCpf(row.cpf) : null,
    hireDate: row.hireDate?.toISOString().slice(0, 10) ?? null,
    isActive: row.isActive,
    acceptsOnlineBooking: row.acceptsOnlineBooking,
    commissionPercentBps: row.commissionPercentBps,
    color: row.color,
    photoUrl: row.photoUrl,
    bio: row.bio,
    address: row.address,
    roles,
    roleLabel: roleLabelFor(roles),
    userStatus: row.user?.status ?? null,
    lastLoginAt: row.user?.lastLoginAt?.toISOString() ?? null,
    servicesCount: row._count.services,
    hasAccount: Boolean(row.userId),
    serviceIds: row.services.map((s) => s.serviceId),
    hours: Array.from({ length: 7 }, (_, weekday) => {
      const found = byWeekday.get(weekday);
      return (
        found ?? {
          weekday,
          isOpen: false,
          openTime: "09:00",
          closeTime: "19:00",
          breakStart: null,
          breakEnd: null,
        }
      );
    }),
  };
}

function maskCpf(cpf: string): string {
  return `${cpf.slice(0, 3)}.***.***-${cpf.slice(-2)}`;
}

/**
 * Cria funcionário com conta de login própria.
 * Retorna a senha temporária (exibida uma única vez).
 */
export async function createTeamMember(
  input: {
    name: string;
    email: string;
    phone?: string | null;
    cpf?: string | null;
    specialty?: string | null;
    address?: string | null;
    hireDate?: string | null;
    photoUrl?: string | null;
    color?: string;
    bio?: string | null;
    role: TeamRole;
    serviceIds?: string[];
    commissionPercentBps?: number;
    acceptsOnlineBooking?: boolean;
    isActive?: boolean;
  },
  actor: { userId: string; role: string },
): Promise<{ id: string; temporaryPassword: string }> {
  if (!TEAM_ROLES.includes(input.role)) {
    throw errors.validation("Perfil de acesso inválido.");
  }

  const email = input.email.trim().toLowerCase();
  const cpf = normalizeCpf(input.cpf);
  const phone = normalizePhone(input.phone);

  const [existingUser, existingCpf, roleRow] = await Promise.all([
    prisma.user.findUnique({ where: { email }, select: { id: true } }),
    cpf
      ? prisma.professional.findFirst({ where: { cpf }, select: { id: true } })
      : Promise.resolve(null),
    prisma.role.findUnique({ where: { code: input.role }, select: { id: true } }),
  ]);

  if (existingUser) {
    throw errors.validation("Já existe uma conta com este e-mail.", {
      email: ["E-mail já cadastrado."],
    });
  }
  if (existingCpf) {
    throw errors.validation("Já existe um funcionário com este CPF.", {
      cpf: ["CPF já cadastrado."],
    });
  }
  if (!roleRow) throw errors.internal("Papel não configurado. Rode o seed.");

  // Só vincula serviços que realmente existem.
  const serviceIds = await resolveServiceIds(input.serviceIds ?? []);

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name: input.name.trim(),
        email,
        phone,
        passwordHash,
        status: input.isActive === false ? "INACTIVE" : "ACTIVE",
        mustChangePassword: true,
        roles: { create: { roleId: roleRow.id, grantedBy: actor.userId } },
      },
      select: { id: true },
    });

    const professional = await tx.professional.create({
      data: {
        userId: user.id,
        displayName: input.name.trim(),
        bio: input.bio ?? null,
        photoUrl: input.photoUrl ?? null,
        color: input.color ?? "#B08D57",
        isActive: input.isActive ?? true,
        cpf,
        phone,
        specialty: input.specialty ?? null,
        address: input.address ?? null,
        hireDate: parseDate(input.hireDate),
        acceptsOnlineBooking: input.acceptsOnlineBooking ?? true,
        commissionPercentBps: input.commissionPercentBps ?? 0,
      },
      select: { id: true },
    });

    if (serviceIds.length > 0) {
      await tx.professionalService.createMany({
        data: serviceIds.map((serviceId) => ({
          professionalId: professional.id,
          serviceId,
        })),
      });
    }

    // Escala própria nasce com o mesmo horário da barbearia (editável depois).
    const generalHours = await tx.businessHour.findMany({
      where: { professionalId: null },
      select: {
        weekday: true,
        isOpen: true,
        openTime: true,
        closeTime: true,
        breakStart: true,
        breakEnd: true,
      },
      orderBy: { weekday: "asc" },
    });

    const hoursToCreate =
      generalHours.length > 0
        ? generalHours
        : DEFAULT_HOURS.map((h) => ({
            ...h,
            breakStart: null as string | null,
            breakEnd: null as string | null,
          }));

    await tx.businessHour.createMany({
      data: hoursToCreate.map((hour) => ({
        professionalId: professional.id,
        weekday: hour.weekday,
        isOpen: hour.isOpen,
        openTime: hour.openTime,
        closeTime: hour.closeTime,
        breakStart: hour.breakStart,
        breakEnd: hour.breakEnd,
      })),
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "team.create",
      entity: "professional",
      entityId: professional.id,
      after: {
        name: input.name.trim(),
        email,
        role: input.role,
        specialty: input.specialty ?? null,
        serviceIds,
      },
    });

    return professional;
  });

  return { id: created.id, temporaryPassword };
}

async function resolveServiceIds(serviceIds: string[]): Promise<string[]> {
  const unique = [...new Set(serviceIds)];
  if (unique.length === 0) return [];

  const found = await prisma.service.findMany({
    where: { id: { in: unique }, deletedAt: null },
    select: { id: true },
  });

  if (found.length !== unique.length) {
    throw errors.validation("Um ou mais serviços selecionados não existem.");
  }

  return found.map((service) => service.id);
}

/**
 * Atualiza dados do funcionário.
 *
 * Se o profissional ainda não tiver conta (ex.: cadastro antigo sem login),
 * cria uma agora e devolve `temporaryPassword`.
 */
export async function updateTeamMember(
  professionalId: string,
  input: {
    name?: string;
    email?: string;
    phone?: string | null;
    cpf?: string | null;
    specialty?: string | null;
    address?: string | null;
    hireDate?: string | null;
    photoUrl?: string | null;
    color?: string;
    bio?: string | null;
    role?: TeamRole;
    serviceIds?: string[];
    commissionPercentBps?: number;
    acceptsOnlineBooking?: boolean;
    isActive?: boolean;
  },
  actor: { userId: string; role: string },
): Promise<{ temporaryPassword: string | null }> {
  const current = await prisma.professional.findUnique({
    where: { id: professionalId },
    select: {
      id: true,
      userId: true,
      displayName: true,
      isActive: true,
      cpf: true,
      specialty: true,
      phone: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          roles: { select: { role: { select: { code: true } } } },
        },
      },
    },
  });

  if (!current) throw errors.notFound("Funcionário não encontrado.");

  const currentRoles = (current.user?.roles.map((r) => r.role.code) ?? []) as Role[];
  if (currentRoles.includes("ADMIN")) {
    throw errors.forbidden(
      "Contas de administrador são gerenciadas na área de administração.",
    );
  }
  if (current.userId === actor.userId && input.role && input.role !== currentRoles[0]) {
    throw errors.conflict("Você não pode alterar o próprio perfil de acesso.");
  }

  const email =
    input.email !== undefined ? input.email.trim().toLowerCase() : undefined;
  const cpf = input.cpf !== undefined ? normalizeCpf(input.cpf) : undefined;
  const phone = input.phone !== undefined ? normalizePhone(input.phone) : undefined;

  if (email) {
    const taken = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (taken && taken.id !== current.userId) {
      throw errors.validation("Este e-mail já pertence a outra conta.", {
        email: ["E-mail já cadastrado."],
      });
    }
  }

  if (cpf) {
    const taken = await prisma.professional.findFirst({
      where: { cpf, id: { not: professionalId } },
      select: { id: true },
    });
    if (taken) {
      throw errors.validation("Este CPF já pertence a outro funcionário.", {
        cpf: ["CPF já cadastrado."],
      });
    }
  }

  const serviceIds =
    input.serviceIds !== undefined
      ? await resolveServiceIds(input.serviceIds)
      : undefined;

  const roleRow = input.role
    ? await prisma.role.findUnique({
        where: { code: input.role },
        select: { id: true },
      })
    : null;

  if (input.role && !roleRow) {
    throw errors.validation("Perfil de acesso inválido.");
  }

  let temporaryPassword: string | null = null;
  let passwordHash: string | null = null;

  if (!current.userId && email && input.role) {
    temporaryPassword = generateTemporaryPassword();
    passwordHash = await hashPassword(temporaryPassword);
  }

  await prisma.$transaction(async (tx) => {
    let userId = current.userId;

    if (!userId && passwordHash && email && roleRow) {
      const user = await tx.user.create({
        data: {
          name: (input.name ?? current.displayName).trim(),
          email,
          phone: phone ?? current.phone,
          passwordHash,
          status: "ACTIVE",
          mustChangePassword: true,
          roles: { create: { roleId: roleRow.id, grantedBy: actor.userId } },
        },
        select: { id: true },
      });
      userId = user.id;
    } else if (userId) {
      await tx.user.update({
        where: { id: userId },
        data: {
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          ...(email !== undefined ? { email } : {}),
          ...(phone !== undefined ? { phone } : {}),
        },
      });

      if (input.role && roleRow) {
        await tx.userRole.deleteMany({ where: { userId } });
        await tx.userRole.create({
          data: { userId, roleId: roleRow.id, grantedBy: actor.userId },
        });
        // Permissões mudaram: força o recarregamento do contexto na próxima sessão.
        await tx.user.update({
          where: { id: userId },
          data: { sessionVersion: { increment: 1 } },
        });
      }
    }

    if (!current.userId && userId) {
      await tx.professional.update({
        where: { id: professionalId },
        data: { userId },
      });
    }

    await tx.professional.update({
      where: { id: professionalId },
      data: {
        ...(input.name !== undefined ? { displayName: input.name.trim() } : {}),
        ...(input.bio !== undefined ? { bio: input.bio } : {}),
        ...(input.photoUrl !== undefined ? { photoUrl: input.photoUrl } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(cpf !== undefined ? { cpf } : {}),
        ...(phone !== undefined ? { phone } : {}),
        ...(input.specialty !== undefined ? { specialty: input.specialty } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.hireDate !== undefined
          ? { hireDate: parseDate(input.hireDate) }
          : {}),
        ...(input.acceptsOnlineBooking !== undefined
          ? { acceptsOnlineBooking: input.acceptsOnlineBooking }
          : {}),
        ...(input.commissionPercentBps !== undefined
          ? { commissionPercentBps: input.commissionPercentBps }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });

    if (serviceIds !== undefined) {
      await tx.professionalService.deleteMany({ where: { professionalId } });
      if (serviceIds.length > 0) {
        await tx.professionalService.createMany({
          data: serviceIds.map((serviceId) => ({
            professionalId,
            serviceId,
          })),
        });
      }
    }

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "team.update",
      entity: "professional",
      entityId: professionalId,
      before: {
        name: current.user?.name ?? current.displayName,
        email: current.user?.email ?? null,
        specialty: current.specialty,
        role: currentRoles[0] ?? null,
        isActive: current.isActive,
      },
      after: {
        name: input.name ?? current.user?.name ?? current.displayName,
        email: email ?? current.user?.email ?? null,
        specialty: input.specialty ?? current.specialty,
        role: input.role ?? currentRoles[0] ?? null,
        isActive: input.isActive ?? current.isActive,
      },
    });
  });

  return { temporaryPassword };
}

/** Ativa/desativa o funcionário e a conta de login. */
export async function setTeamMemberActive(
  professionalId: string,
  isActive: boolean,
  actor: { userId: string; role: string },
  reason?: string | null,
): Promise<void> {
  const current = await prisma.professional.findUnique({
    where: { id: professionalId },
    select: {
      id: true,
      userId: true,
      displayName: true,
      isActive: true,
      user: {
        select: {
          id: true,
          status: true,
          roles: { select: { role: { select: { code: true } } } },
        },
      },
    },
  });

  if (!current) throw errors.notFound("Funcionário não encontrado.");

  const roles = current.user?.roles.map((r) => r.role.code) ?? [];
  if (roles.includes("ADMIN")) {
    throw errors.forbidden(
      "Contas de administrador são gerenciadas na área de administração.",
    );
  }
  if (!isActive && current.userId === actor.userId) {
    throw new AppError(
      "INVALID_STATE",
      "Você não pode desativar a própria conta.",
    );
  }

  if (current.isActive === isActive && current.user?.status === (isActive ? "ACTIVE" : "INACTIVE")) {
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.professional.update({
      where: { id: professionalId },
      data: { isActive },
    });

    if (current.userId) {
      await tx.user.update({
        where: { id: current.userId },
        data: { status: isActive ? "ACTIVE" : "INACTIVE" },
      });

      if (!isActive) {
        await tx.session.updateMany({
          where: { userId: current.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.user.update({
          where: { id: current.userId },
          data: { sessionVersion: { increment: 1 } },
        });
      }
    }

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "team.status_change",
      entity: "professional",
      entityId: professionalId,
      before: { isActive: current.isActive, userStatus: current.user?.status ?? null },
      after: { isActive, reason: reason ?? null },
    });
  });
}

/** Profissionais ativos para filtros de agenda e seleção de serviço. */
export async function listActiveProfessionals(): Promise<
  { id: string; displayName: string; color: string }[]
> {
  return prisma.professional.findMany({
    where: { isActive: true },
    select: { id: true, displayName: true, color: true },
    orderBy: { displayName: "asc" },
  });
}
