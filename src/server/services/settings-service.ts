import "server-only";

import { prisma } from "@/server/db/client";
import { errors } from "@/lib/errors";
import { writeAuditLog } from "@/server/audit/log";
import type {
  BusinessHoursInput,
  BusinessSettingsInput,
} from "@/lib/validations/settings";
import { getBusinessSettings } from "./availability-service";

/**
 * Configurações da barbearia e horários de funcionamento.
 *
 * Horários têm dois escopos:
 *  · geral (`professionalId = null`) — vale para todos
 *  · exceção do profissional — sobrepõe a regra geral no dia
 *
 * Salvar um escopo substitui os sete dias de forma atômica, evitando estados
 * intermediários inválidos (ex.: dia aberto sem fechamento).
 */

export type SettingsView = {
  tradeName: string;
  legalName: string | null;
  document: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  addressStreet: string | null;
  addressNumber: string | null;
  addressComplement: string | null;
  addressDistrict: string | null;
  addressCity: string | null;
  addressState: string | null;
  addressZip: string | null;
  timezone: string;
  slotGranularityMin: number;
  minLeadTimeMin: number;
  maxAdvanceDays: number;
  cancelMinHours: number;
  rescheduleMinHours: number;
  noShowFeeCents: number;
  orderReservationTtlHours: number;
  aboutText: string | null;
};

export async function getSettingsView(): Promise<SettingsView> {
  const settings = await prisma.businessSetting.findUnique({
    where: { id: "1" },
    select: {
      tradeName: true,
      legalName: true,
      document: true,
      phone: true,
      whatsapp: true,
      email: true,
      addressStreet: true,
      addressNumber: true,
      addressComplement: true,
      addressDistrict: true,
      addressCity: true,
      addressState: true,
      addressZip: true,
      timezone: true,
      slotGranularityMin: true,
      minLeadTimeMin: true,
      maxAdvanceDays: true,
      cancelMinHours: true,
      rescheduleMinHours: true,
      noShowFeeCents: true,
      orderReservationTtlHours: true,
      aboutText: true,
    },
  });

  if (!settings) {
    throw errors.internal(
      "Configuração ausente. Execute o seed de referência.",
    );
  }

  return settings;
}

export async function updateSettings(
  input: BusinessSettingsInput,
  actor: { userId: string; role: string },
): Promise<void> {
  const before = await getSettingsView();

  await prisma.$transaction(async (tx) => {
    await tx.businessSetting.update({
      where: { id: "1" },
      data: {
        tradeName: input.tradeName,
        legalName: input.legalName ?? null,
        document: input.document ?? null,
        phone: input.phone ?? null,
        whatsapp: input.whatsapp ?? null,
        email: input.email ?? null,
        addressStreet: input.addressStreet ?? null,
        addressNumber: input.addressNumber ?? null,
        addressComplement: input.addressComplement ?? null,
        addressDistrict: input.addressDistrict ?? null,
        addressCity: input.addressCity ?? null,
        addressState: input.addressState ?? null,
        addressZip: input.addressZip ?? null,
        timezone: input.timezone,
        slotGranularityMin: input.slotGranularityMin,
        minLeadTimeMin: input.minLeadTimeMin,
        maxAdvanceDays: input.maxAdvanceDays,
        cancelMinHours: input.cancelMinHours,
        rescheduleMinHours: input.rescheduleMinHours,
        noShowFeeCents: input.noShowFeeCents,
        orderReservationTtlHours: input.orderReservationTtlHours,
        aboutText: input.aboutText ?? null,
        updatedById: actor.userId,
      },
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "settings.update",
      entity: "business_settings",
      entityId: "1",
      before: {
        tradeName: before.tradeName,
        timezone: before.timezone,
        slotGranularityMin: before.slotGranularityMin,
        minLeadTimeMin: before.minLeadTimeMin,
        maxAdvanceDays: before.maxAdvanceDays,
        cancelMinHours: before.cancelMinHours,
        rescheduleMinHours: before.rescheduleMinHours,
      },
      after: {
        tradeName: input.tradeName,
        timezone: input.timezone,
        slotGranularityMin: input.slotGranularityMin,
        minLeadTimeMin: input.minLeadTimeMin,
        maxAdvanceDays: input.maxAdvanceDays,
        cancelMinHours: input.cancelMinHours,
        rescheduleMinHours: input.rescheduleMinHours,
      },
    });
  });
}

export type HourRow = {
  weekday: number;
  isOpen: boolean;
  openTime: string;
  closeTime: string;
  breakStart: string | null;
  breakEnd: string | null;
};

const DEFAULT_DAY: HourRow = {
  weekday: 0,
  isOpen: false,
  openTime: "09:00",
  closeTime: "19:00",
  breakStart: null,
  breakEnd: null,
};

/** Horários de um escopo, sempre com os sete dias preenchidos. */
export async function getHours(
  professionalId: string | null,
): Promise<{ professionalId: string | null; hours: HourRow[] }> {
  const rows = await prisma.businessHour.findMany({
    where: { professionalId },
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

  const byWeekday = new Map(rows.map((r) => [r.weekday, r]));
  const hours: HourRow[] = [];

  for (let weekday = 0; weekday <= 6; weekday += 1) {
    const found = byWeekday.get(weekday);
    hours.push(
      found
        ? {
            weekday,
            isOpen: found.isOpen,
            openTime: found.openTime,
            closeTime: found.closeTime,
            breakStart: found.breakStart,
            breakEnd: found.breakEnd,
          }
        : { ...DEFAULT_DAY, weekday },
    );
  }

  return { professionalId, hours };
}

export async function updateHours(
  input: BusinessHoursInput,
  actor: { userId: string; role: string },
): Promise<void> {
  const professionalId = input.professionalId ?? null;

  if (professionalId) {
    const professional = await prisma.professional.findUnique({
      where: { id: professionalId },
      select: { id: true },
    });
    if (!professional) {
      throw errors.notFound("Profissional não encontrado.");
    }
  }

  const before = await getHours(professionalId);

  await prisma.$transaction(async (tx) => {
    // Substitui o conjunto inteiro: evita combinações parciais inválidas.
    await tx.businessHour.deleteMany({ where: { professionalId } });

    await tx.businessHour.createMany({
      data: input.hours.map((hour) => ({
        professionalId,
        weekday: hour.weekday,
        isOpen: hour.isOpen,
        openTime: hour.openTime,
        closeTime: hour.closeTime,
        breakStart: hour.isOpen ? (hour.breakStart ?? null) : null,
        breakEnd: hour.isOpen ? (hour.breakEnd ?? null) : null,
      })),
    });

    await writeAuditLog(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "hours.update",
      entity: "business_hours",
      entityId: professionalId ?? "general",
      before: {
        hours: before.hours.map((h) => ({
          weekday: h.weekday,
          isOpen: h.isOpen,
          openTime: h.openTime,
          closeTime: h.closeTime,
        })),
      },
      after: {
        hours: input.hours.map((h) => ({
          weekday: h.weekday,
          isOpen: h.isOpen,
          openTime: h.openTime,
          closeTime: h.closeTime,
        })),
      },
    });
  });
}

export { getBusinessSettings };
