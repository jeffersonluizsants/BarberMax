import "server-only";

import { cache } from "react";
import { prisma } from "@/server/db/client";
import { AppError, errors } from "@/lib/errors";
import type { AppointmentStatus, Prisma } from "@/generated/prisma/client";
import {
  computeFreeSlots,
  type BusyInterval,
  type DayOpening,
  type FreeSlot,
} from "@/domain/availability";
import {
  addDaysToDateString,
  addMinutes,
  localToUtc,
  minutesBetween,
  toLocalDateString,
} from "@/domain/time";
import { writeAuditLog } from "@/server/audit/log";

/**
 * Disponibilidade — leitura do banco + cálculo puro.
 *
 * O cálculo em si vive em `src/domain/availability.ts` (sem I/O).
 * Aqui só buscamos os dados e convertemos para os tipos do domínio.
 */

/** Estados que ocupam a agenda. */
export const BLOCKING_STATUSES: AppointmentStatus[] = [
  "PENDING",
  "CONFIRMED",
  "IN_PROGRESS",
];

/**
 * Configuração é lida em praticamente toda página. `cache` deduplica dentro da
 * mesma requisição (layout + página + serviços), evitando idas extras ao banco.
 */
const getSettings = cache(async (): Promise<{
  timezone: string;
  slotGranularityMin: number;
  minLeadTimeMin: number;
  maxAdvanceDays: number;
  cancelMinHours: number;
  rescheduleMinHours: number;
}> => {
  const settings = await prisma.businessSetting.findUnique({
    where: { id: "1" },
    select: {
      timezone: true,
      slotGranularityMin: true,
      minLeadTimeMin: true,
      maxAdvanceDays: true,
      cancelMinHours: true,
      rescheduleMinHours: true,
    },
  });

  if (!settings) {
    throw errors.internal(
      "Configuração da barbearia ausente. Execute o seed de referência.",
    );
  }

  return settings;
});

/**
 * Tipo mínimo de cliente de banco: aceita o PrismaClient global ou o
 * cliente transacional. Usado para manter leituras consistentes.
 */
type DbClient = Prisma.TransactionClient;

/**
 * Horário de funcionamento aplicável.
 * Precedência: exceção do profissional > regra geral (professionalId = null).
 */
async function getOpenings(
  db: DbClient,
  professionalId: string,
): Promise<DayOpening[]> {
  const rows = await db.businessHour.findMany({
    where: {
      OR: [{ professionalId: null }, { professionalId }],
    },
    select: {
      professionalId: true,
      weekday: true,
      isOpen: true,
      openTime: true,
      closeTime: true,
      breakStart: true,
      breakEnd: true,
    },
    orderBy: { weekday: "asc" },
  });

  // Regras gerais primeiro; específicas depois (assim a última vence).
  const general = rows.filter((r) => r.professionalId === null);
  const specific = rows.filter((r) => r.professionalId !== null);

  return [...general, ...specific].map((row) => ({
    weekday: row.weekday,
    isOpen: row.isOpen,
    openTime: row.openTime,
    closeTime: row.closeTime,
    breakStart: row.breakStart,
    breakEnd: row.breakEnd,
  }));
}

/**
 * Intervalos já ocupados (agendamentos ativos + bloqueios) em um intervalo UTC.
 *
 * As duas consultas são SEQUENCIAIS de propósito: o driver `pg` não suporta
 * pipelining na mesma conexão e emite aviso de depreciação quando recebe
 * consultas simultâneas. O custo é desprezível (índices cobrem o filtro).
 */
async function getBusyIntervals(
  db: DbClient,
  professionalId: string,
  from: Date,
  to: Date,
  excludeAppointmentId?: string,
): Promise<BusyInterval[]> {
  const appointments = await db.appointment.findMany({
    where: {
      professionalId,
      status: { in: BLOCKING_STATUSES },
      occupiedStart: { lt: to },
      occupiedEnd: { gt: from },
      ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
    },
    select: { occupiedStart: true, occupiedEnd: true },
  });

  const blocks = await db.blockedTime.findMany({
    where: {
      professionalId,
      startsAt: { lt: to },
      endsAt: { gt: from },
    },
    select: { startsAt: true, endsAt: true },
  });

  return [
    ...appointments.map((a) => ({ start: a.occupiedStart, end: a.occupiedEnd })),
    ...blocks.map((b) => ({ start: b.startsAt, end: b.endsAt })),
  ];
}

export type ProfessionalOption = {
  id: string;
  displayName: string;
  photoUrl: string | null;
  color: string;
};

export type ServiceOption = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  durationMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  imageUrl: string | null;
  categoryName: string | null;
};

/** Profissionais ativos que executam o serviço. */
export async function listProfessionalsForService(
  serviceId: string,
): Promise<ProfessionalOption[]> {
  const rows = await prisma.professional.findMany({
    where: {
      isActive: true,
      services: { some: { serviceId } },
    },
    select: {
      id: true,
      displayName: true,
      photoUrl: true,
      color: true,
    },
    orderBy: { displayName: "asc" },
  });

  return rows;
}

/** Profissionais ativos (para quando o serviço ainda não foi escolhido). */
export async function listActiveProfessionals(): Promise<ProfessionalOption[]> {
  return prisma.professional.findMany({
    where: { isActive: true },
    select: { id: true, displayName: true, photoUrl: true, color: true },
    orderBy: { displayName: "asc" },
  });
}

/**
 * Slots livres de um dia para um serviço/profissional.
 * `now` é injetável para testes determinísticos.
 */
export async function getAvailability(params: {
  serviceId: string;
  professionalId: string;
  date: string;
  now?: Date;
  /** Ignora este agendamento ao calcular ocupação (usado no reagendamento). */
  excludeAppointmentId?: string;
}): Promise<{
  date: string;
  timezone: string;
  service: ServiceOption;
  slots: FreeSlot[];
}> {
  const now = params.now ?? new Date();

  const service = await prisma.service.findFirst({
    where: {
      id: params.serviceId,
      isActive: true,
      deletedAt: null,
      professionals: { some: { professionalId: params.professionalId } },
    },
    select: {
      id: true,
      name: true,
      description: true,
      priceCents: true,
      durationMin: true,
      bufferBeforeMin: true,
      bufferAfterMin: true,
      imageUrl: true,
      category: { select: { name: true } },
    },
  });

  if (!service) {
    throw new AppError(
      "PROFESSIONAL_SERVICE_MISMATCH",
      "Este profissional não realiza o serviço selecionado.",
    );
  }

  const professional = await prisma.professional.findFirst({
    where: { id: params.professionalId, isActive: true },
    select: { id: true },
  });

  if (!professional) {
    throw errors.notFound("Profissional não encontrado ou inativo.");
  }

  const settings = await getSettings();
  const openings = await getOpenings(prisma, params.professionalId);

  // Intervalo UTC que cobre o dia local (com folga para fusos).
  const dayStart = localToUtc(params.date, "00:00", settings.timezone);
  const dayEnd = localToUtc(params.date, "23:59", settings.timezone);
  const busy = await getBusyIntervals(
    prisma,
    params.professionalId,
    addMinutes(dayStart, -180),
    addMinutes(dayEnd, 180),
    params.excludeAppointmentId,
  );

  const slots = computeFreeSlots({
    date: params.date,
    timezone: settings.timezone,
    openings,
    busy,
    policy: {
      durationMin: service.durationMin,
      bufferBeforeMin: service.bufferBeforeMin,
      bufferAfterMin: service.bufferAfterMin,
    },
    rules: {
      slotGranularityMin: settings.slotGranularityMin,
      minLeadTimeMin: settings.minLeadTimeMin,
      maxAdvanceDays: settings.maxAdvanceDays,
    },
    now,
  });

  return {
    date: params.date,
    timezone: settings.timezone,
    service: {
      id: service.id,
      name: service.name,
      description: service.description,
      priceCents: service.priceCents,
      durationMin: service.durationMin,
      bufferBeforeMin: service.bufferBeforeMin,
      bufferAfterMin: service.bufferAfterMin,
      imageUrl: service.imageUrl,
      categoryName: service.category?.name ?? null,
    },
    slots,
  };
}

/**
 * Dias com vaga nos próximos N dias — usado pelo seletor de data.
 */
export async function getAvailableDates(params: {
  serviceId: string;
  professionalId: string;
  daysAhead?: number;
  now?: Date;
}): Promise<{ date: string; hasSlots: boolean }[]> {
  const now = params.now ?? new Date();
  const settings = await getSettings();
  const openings = await getOpenings(prisma, params.professionalId);

  const service = await prisma.service.findFirst({
    where: {
      id: params.serviceId,
      isActive: true,
      deletedAt: null,
      professionals: { some: { professionalId: params.professionalId } },
    },
    select: {
      durationMin: true,
      bufferBeforeMin: true,
      bufferAfterMin: true,
    },
  });

  if (!service) return [];

  const total = params.daysAhead ?? settings.maxAdvanceDays;
  const startDate = toLocalDateString(now, settings.timezone);

  const rangeStart = localToUtc(startDate, "00:00", settings.timezone);
  const rangeEnd = localToUtc(
    addDaysToDateString(startDate, total),
    "00:00",
    settings.timezone,
  );

  const busy = await getBusyIntervals(
    prisma,
    params.professionalId,
    rangeStart,
    rangeEnd,
  );

  const result: { date: string; hasSlots: boolean }[] = [];

  for (let index = 0; index < total; index += 1) {
    const date = addDaysToDateString(startDate, index);

    const slots = computeFreeSlots({
      date,
      timezone: settings.timezone,
      openings,
      busy,
      policy: {
        durationMin: service.durationMin,
        bufferBeforeMin: service.bufferBeforeMin,
        bufferAfterMin: service.bufferAfterMin,
      },
      rules: {
        slotGranularityMin: settings.slotGranularityMin,
        minLeadTimeMin: settings.minLeadTimeMin,
        maxAdvanceDays: settings.maxAdvanceDays,
      },
      now,
    });

    result.push({ date, hasSlots: slots.length > 0 });
  }

  return result;
}

export { getSettings as getBusinessSettings };

/**
 * Duração total ocupada (serviço + buffers), exposta para validações.
 */
export function totalOccupancy(policy: {
  durationMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
}): number {
  return policy.durationMin + policy.bufferBeforeMin + policy.bufferAfterMin;
}

export { minutesBetween };
