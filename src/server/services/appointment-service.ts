import "server-only";

import { randomBytes } from "node:crypto";
import { prisma } from "@/server/db/client";
import { AppError, errors } from "@/lib/errors";
import type { AppointmentStatus, Prisma } from "@/generated/prisma/client";
import {
  computeFreeSlots,
  type BusyInterval,
  type DayOpening,
} from "@/domain/availability";
import {
  addMinutes,
  localToUtc,
  minutesBetween,
  toLocalDateString,
} from "@/domain/time";
import { writeAuditLog } from "@/server/audit/log";
import { getBusinessSettings } from "./availability-service";
import type { CompletionPaymentInput } from "@/lib/validations/finance";

/**
 * Serviço de agendamentos.
 *
 * Toda mutação segue o mesmo padrão:
 *   1. validação de dados e de estado (fora da transação)
 *   2. transação com lock do profissional (`SELECT ... FOR UPDATE`)
 *   3. recálculo de disponibilidade DENTRO da transação
 *   4. gravação do agendamento + histórico de status + auditoria
 *
 * A constraint `appointments_no_overlap` é a última linha de defesa: mesmo
 * que algo escape da lógica acima, o PostgreSQL recusa a escrita.
 */

const BLOCKING: AppointmentStatus[] = ["PENDING", "CONFIRMED", "IN_PROGRESS"];

// ─────────────────────────────────────────────────────────────────────────────
// Código público curto (ex.: "BM-7K2QX")
// ─────────────────────────────────────────────────────────────────────────────

function generateCode(): string {
  // Sem caracteres ambíguos (0/O, 1/I/L).
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(5);
  let code = "";
  for (const byte of bytes) {
    code += alphabet[byte % alphabet.length];
  }
  return `BM-${code}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Tipos
// ─────────────────────────────────────────────────────────────────────────────

export type AppointmentSummary = {
  id: string;
  code: string;
  status: AppointmentStatus;
  startsAt: string;
  endsAt: string;
  serviceDate: string;
  durationMin: number;
  priceCents: number;
  serviceName: string;
  professionalName: string;
  customerName: string;
  customerPhone: string;
  notes: string | null;
  canCancel: boolean;
  canReschedule: boolean;
};

type SettingsRow = Awaited<ReturnType<typeof getBusinessSettings>>;

// ─────────────────────────────────────────────────────────────────────────────
// Helpers internos
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Tipo mínimo de cliente de banco: aceita tanto o PrismaClient global quanto
 * o cliente transacional. Permite que as leituras participem da MESMA
 * transação — requisito para o lock fazer sentido.
 */
type DbClient = Prisma.TransactionClient;

async function getOpeningsFor(
  db: DbClient,
  professionalId: string,
): Promise<DayOpening[]> {
  const rows = await db.businessHour.findMany({
    where: { OR: [{ professionalId: null }, { professionalId }] },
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

async function getBusyInRange(
  db: DbClient,
  professionalId: string,
  from: Date,
  to: Date,
  excludeAppointmentId?: string,
): Promise<BusyInterval[]> {
  const appointments = await db.appointment.findMany({
    where: {
      professionalId,
      status: { in: BLOCKING },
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

/**
 * Confirma no servidor que o horário é ofertável.
 * Nunca confiar no que o cliente enviou.
 *
 * IMPORTANTE: recebe o cliente de banco (`db`). Dentro de uma transação,
 * todas as leituras devem usar o `tx` — caso contrário a revalidação enxerga
 * um snapshot fora do lock e não protege contra concorrência.
 */
async function assertSlotIsBookable(params: {
  db: DbClient;
  professionalId: string;
  service: {
    durationMin: number;
    bufferBeforeMin: number;
    bufferAfterMin: number;
  };
  startsAt: Date;
  settings: SettingsRow;
  now: Date;
  excludeAppointmentId?: string;
}): Promise<void> {
  const { db, professionalId, service, startsAt, settings, now } = params;

  const date = toLocalDateString(startsAt, settings.timezone);
  const dayStart = addMinutes(startsAt, -240);
  const dayEnd = addMinutes(startsAt, 240);

  const openings = await getOpeningsFor(db, professionalId);
  const busy = await getBusyInRange(
    db,
    professionalId,
    dayStart,
    dayEnd,
    params.excludeAppointmentId,
  );

  const policy = {
    durationMin: service.durationMin,
    bufferBeforeMin: service.bufferBeforeMin,
    bufferAfterMin: service.bufferAfterMin,
  };
  const rules = {
    slotGranularityMin: settings.slotGranularityMin,
    minLeadTimeMin: settings.minLeadTimeMin,
    maxAdvanceDays: settings.maxAdvanceDays,
  };

  // 1. O dia está aberto? O slot cabe na janela de funcionamento,
  //    independente de estar ocupado?
  const structurallyValid = computeFreeSlots({
    date,
    timezone: settings.timezone,
    openings,
    busy: [],
    policy,
    rules: { ...rules, minLeadTimeMin: 0 },
    now,
  }).some((slot) => slot.startsAt.getTime() === startsAt.getTime());

  if (!structurallyValid) {
    throw new AppError(
      "OUTSIDE_BUSINESS_HOURS",
      "Este horário está fora do período de atendimento.",
    );
  }

  // 2. O slot está livre agora (considerando agendamentos e bloqueios)?
  const stillFree = computeFreeSlots({
    date,
    timezone: settings.timezone,
    openings,
    busy,
    policy,
    rules,
    now,
  }).some((slot) => slot.startsAt.getTime() === startsAt.getTime());

  if (!stillFree) {
    throw new AppError(
      "SLOT_UNAVAILABLE",
      "Este horário acabou de ser ocupado. Escolha outro, por favor.",
    );
  }
}

/** Lock pessimista do profissional: serializa criações concorrentes. */
/**
 * Lock pessimista do profissional: serializa criações concorrentes.
 *
 * Usa um `UPDATE` na própria linha em vez de `SELECT ... FOR UPDATE`.
 * Motivo: o UPDATE também adquire o lock de linha até o fim da transação,
 * mas passa pelo cliente Prisma tipado em vez de SQL bruto. O driver `pg`
 * emite aviso de depreciação quando `queryRaw` disputa a conexão com outras
 * consultas — este caminho evita o problema sem perder o efeito de lock.
 *
 * O `updatedAt` é reescrito com o próprio valor conceitualmente igual; o
 * objetivo aqui é apenas o lock, não a alteração de dados.
 */
async function lockProfessional(
  tx: Prisma.TransactionClient,
  professionalId: string,
): Promise<void> {
  await tx.professional.update({
    where: { id: professionalId },
    data: { updatedAt: new Date() },
    select: { id: true },
  });
}

function toSummary(
  appointment: {
    id: string;
    code: string;
    status: AppointmentStatus;
    startsAt: Date;
    endsAt: Date;
    serviceDate: Date;
    durationMin: number;
    priceCents: number;
    notes: string | null;
    customer: { name: string; phone: string };
    professional: { displayName: string };
    items: { nameSnapshot: string }[];
  },
  policy: { cancelMinHours: number; rescheduleMinHours: number },
  now: Date,
): AppointmentSummary {
  const isActive = BLOCKING.includes(appointment.status);
  const minutesUntil =
    (appointment.startsAt.getTime() - now.getTime()) / 60_000;

  return {
    id: appointment.id,
    code: appointment.code,
    status: appointment.status,
    startsAt: appointment.startsAt.toISOString(),
    endsAt: appointment.endsAt.toISOString(),
    serviceDate: appointment.serviceDate.toISOString().slice(0, 10),
    durationMin: appointment.durationMin,
    priceCents: appointment.priceCents,
    serviceName: appointment.items[0]?.nameSnapshot ?? "Serviço",
    professionalName: appointment.professional.displayName,
    customerName: appointment.customer.name,
    customerPhone: appointment.customer.phone,
    notes: appointment.notes,
    canCancel:
      isActive && minutesUntil >= policy.cancelMinHours * 60,
    canReschedule:
      isActive && minutesUntil >= policy.rescheduleMinHours * 60,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Criação — cliente
// ─────────────────────────────────────────────────────────────────────────────

export async function createCustomerAppointment(params: {
  userId: string;
  serviceId: string;
  professionalId: string;
  startsAt: Date;
  notes?: string | null;
}): Promise<AppointmentSummary> {
  const { userId, serviceId, professionalId, startsAt } = params;

  const customer = await prisma.customer.findUnique({
    where: { userId },
    select: { id: true, name: true },
  });

  if (!customer) {
    throw errors.notFound(
      "Perfil de cliente não encontrado. Complete seu cadastro.",
    );
  }

  return createAppointmentCore({
    customerId: customer.id,
    serviceId,
    professionalId,
    startsAt,
    notes: params.notes ?? null,
    createdById: userId,
    actorUserId: userId,
    actorRole: "CLIENT",
    initialStatus: "PENDING",
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Criação — staff (manual, na agenda)
// ─────────────────────────────────────────────────────────────────────────────

export async function createStaffAppointment(params: {
  actorUserId: string;
  customerId: string;
  serviceId: string;
  professionalId: string;
  startsAt: Date;
  notes?: string | null;
  /** Status inicial: staff pode já confirmar. */
  status?: "PENDING" | "CONFIRMED";
}): Promise<AppointmentSummary> {
  const customer = await prisma.customer.findUnique({
    where: { id: params.customerId },
    select: { id: true },
  });

  if (!customer) throw errors.notFound("Cliente não encontrado.");

  return createAppointmentCore({
    customerId: params.customerId,
    serviceId: params.serviceId,
    professionalId: params.professionalId,
    startsAt: params.startsAt,
    notes: params.notes ?? null,
    createdById: params.actorUserId,
    actorUserId: params.actorUserId,
    actorRole: "PROFESSIONAL",
    initialStatus: params.status ?? "CONFIRMED",
  });
}

async function createAppointmentCore(params: {
  customerId: string;
  serviceId: string;
  professionalId: string;
  startsAt: Date;
  notes: string | null;
  createdById: string;
  actorUserId: string;
  actorRole: string;
  initialStatus: "PENDING" | "CONFIRMED";
}): Promise<AppointmentSummary> {
  const settings = await getBusinessSettings();
  const now = new Date();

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
      priceCents: true,
      durationMin: true,
      bufferBeforeMin: true,
      bufferAfterMin: true,
      autoConsumeStock: true,
    },
  });

  if (!service) {
    throw new AppError(
      "PROFESSIONAL_SERVICE_MISMATCH",
      "Serviço indisponível para este profissional.",
    );
  }

  const professional = await prisma.professional.findFirst({
    where: { id: params.professionalId, isActive: true },
    select: { id: true },
  });

  if (!professional) throw errors.notFound("Profissional não encontrado.");

  // Validação prévia (fora da transação) — falha rápido com boa mensagem.
  await assertSlotIsBookable({
    db: prisma,
    professionalId: params.professionalId,
    service,
    startsAt: params.startsAt,
    settings,
    now,
  });

  const endsAt = addMinutes(params.startsAt, service.durationMin);
  const occupiedStart = addMinutes(
    params.startsAt,
    -service.bufferBeforeMin,
  );
  const occupiedEnd = addMinutes(endsAt, service.bufferAfterMin);
  const serviceDate = localToUtc(
    toLocalDateString(params.startsAt, settings.timezone),
    "00:00",
    settings.timezone,
  );

  const created = await prisma.$transaction(async (tx) => {
    // Serializa por profissional: duas requisições concorrentes não
    // conseguem validar e inserir ao mesmo tempo.
    await lockProfessional(tx, params.professionalId);

    // Revalida DENTRO da transação, com o lock adquirido.
    // Todas as leituras usam `tx` — senão o lock não protege nada.
    await assertSlotIsBookable({
      db: tx,
      professionalId: params.professionalId,
      service,
      startsAt: params.startsAt,
      settings,
      now,
    });

    const appointment = await tx.appointment.create({
      data: {
        code: generateCode(),
        customerId: params.customerId,
        professionalId: params.professionalId,
        status: params.initialStatus,
        startsAt: params.startsAt,
        endsAt,
        serviceDate,
        durationMin: service.durationMin,
        priceCents: service.priceCents,
        bufferBeforeMin: service.bufferBeforeMin,
        bufferAfterMin: service.bufferAfterMin,
        occupiedStart,
        occupiedEnd,
        notes: params.notes,
        createdById: params.createdById,
        items: {
          create: {
            serviceId: service.id,
            nameSnapshot: service.name,
            durationMin: service.durationMin,
            priceCents: service.priceCents,
            quantity: 1,
          },
        },
        statusHistory: {
          create: {
            fromStatus: null,
            toStatus: params.initialStatus,
            changedById: params.actorUserId,
            reason: "Agendamento criado",
          },
        },
      },
      include: {
        customer: { select: { name: true, phone: true } },
        professional: { select: { displayName: true } },
        items: { select: { nameSnapshot: true } },
      },
    });

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      actorRole: params.actorRole,
      action: "appointment.create",
      entity: "appointment",
      entityId: appointment.id,
      after: {
        code: appointment.code,
        startsAt: appointment.startsAt,
        professionalId: params.professionalId,
        serviceId: service.id,
        priceCents: service.priceCents,
        status: params.initialStatus,
      },
    });

    return appointment;
  });

  return toSummary(created, settings, now);
}

// ─────────────────────────────────────────────────────────────────────────────
// Leitura
// ─────────────────────────────────────────────────────────────────────────────

/** Agendamentos de um cliente (próximos e histórico). */
export async function listCustomerAppointments(params: {
  userId: string;
  scope: "upcoming" | "history";
  limit?: number;
}): Promise<AppointmentSummary[]> {
  const customer = await prisma.customer.findUnique({
    where: { userId: params.userId },
    select: { id: true },
  });

  if (!customer) return [];

  const settings = await getBusinessSettings();
  const now = new Date();

  const rows = await prisma.appointment.findMany({
    where: {
      customerId: customer.id,
      ...(params.scope === "upcoming"
        ? {
            status: { in: BLOCKING },
            startsAt: { gte: addMinutes(now, -60) },
          }
        : {
            OR: [
              { status: { in: ["COMPLETED", "NO_SHOW"] } },
              { status: { in: BLOCKING }, startsAt: { lt: now } },
              { status: { in: ["CANCELED", "RESCHEDULED"] } },
            ],
          }),
    },
    select: {
      id: true,
      code: true,
      status: true,
      startsAt: true,
      endsAt: true,
      serviceDate: true,
      durationMin: true,
      priceCents: true,
      notes: true,
      customer: { select: { name: true, phone: true } },
      professional: { select: { displayName: true } },
      items: { select: { nameSnapshot: true } },
    },
    orderBy: { startsAt: params.scope === "upcoming" ? "asc" : "desc" },
    take: params.limit ?? 50,
  });

  return rows.map((row) => toSummary(row, settings, now));
}

/** Agenda diária (staff). */
export async function listAgenda(params: {
  date: string;
  professionalId?: string | null;
}): Promise<{
  date: string;
  timezone: string;
  appointments: AppointmentSummary[];
}> {
  return listAgendaRange({
    start: params.date,
    end: params.date,
    professionalId: params.professionalId,
  });
}

/**
 * Agenda por intervalo de dias — base para as visões diária, semanal e mensal.
 * Recebe datas locais "YYYY-MM-DD" e converte para instantes UTC no banco.
 */
export async function listAgendaRange(params: {
  start: string;
  end: string;
  professionalId?: string | null;
}): Promise<{
  date: string;
  timezone: string;
  appointments: AppointmentSummary[];
}> {
  const settings = await getBusinessSettings();

  const rangeStart = localToUtc(params.start, "00:00", settings.timezone);
  const rangeEnd = localToUtc(params.end, "23:59:59", settings.timezone);

  const rows = await prisma.appointment.findMany({
    where: {
      startsAt: { gte: rangeStart, lte: rangeEnd },
      ...(params.professionalId
        ? { professionalId: params.professionalId }
        : {}),
    },
    select: {
      id: true,
      code: true,
      status: true,
      startsAt: true,
      endsAt: true,
      serviceDate: true,
      durationMin: true,
      priceCents: true,
      notes: true,
      customer: { select: { name: true, phone: true } },
      professional: { select: { displayName: true } },
      items: { select: { nameSnapshot: true } },
    },
    orderBy: [{ startsAt: "asc" }, { professional: { displayName: "asc" } }],
  });

  const now = new Date();

  return {
    date: params.start,
    timezone: settings.timezone,
    appointments: rows.map((row) => toSummary(row, settings, now)),
  };
}

/** Detalhe de um agendamento, respeitando o dono. */
export async function getAppointmentForUser(params: {
  appointmentId: string;
  requesterUserId: string;
  canReadAny: boolean;
}): Promise<AppointmentSummary> {
  const settings = await getBusinessSettings();

  const row = await prisma.appointment.findUnique({
    where: { id: params.appointmentId },
    select: {
      id: true,
      code: true,
      status: true,
      startsAt: true,
      endsAt: true,
      serviceDate: true,
      durationMin: true,
      priceCents: true,
      notes: true,
      customer: { select: { name: true, phone: true, userId: true } },
      professional: { select: { displayName: true } },
      items: { select: { nameSnapshot: true } },
    },
  });

  if (!row) throw errors.notFound("Agendamento não encontrado.");

  const isOwner = row.customer.userId === params.requesterUserId;
  if (!isOwner && !params.canReadAny) {
    // 404 em vez de 403: não revela a existência do registro.
    throw errors.notFound("Agendamento não encontrado.");
  }

  return toSummary(row, settings, new Date());
}

// ─────────────────────────────────────────────────────────────────────────────
// Transições de status
// ─────────────────────────────────────────────────────────────────────────────

type TransitionTarget =
  | "CONFIRMED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELED"
  | "NO_SHOW";

const ALLOWED_TRANSITIONS: Record<TransitionTarget, AppointmentStatus[]> = {
  CONFIRMED: ["PENDING"],
  IN_PROGRESS: ["PENDING", "CONFIRMED"],
  COMPLETED: ["CONFIRMED", "IN_PROGRESS"],
  CANCELED: ["PENDING", "CONFIRMED"],
  NO_SHOW: ["PENDING", "CONFIRMED"],
};

/**
 * Aplica uma transição de status de forma idempotente.
 * A guarda `WHERE status IN (...)` garante que cliques duplos não
 * produzam efeitos colaterais duplicados.
 */
export async function transitionAppointment(params: {
  appointmentId: string;
  target: TransitionTarget;
  actorUserId: string;
  actorRole: string;
  reason?: string | null;
  /** Pagamento informado ao concluir (opcional). */
  payment?: CompletionPaymentInput | null;
  /** Benefício do cartão fidelidade a consumir neste atendimento. */
  useStampRewardId?: string | null;
  /** Assinatura a consumir neste atendimento. */
  useSubscriptionId?: string | null;
}): Promise<{
  status: AppointmentStatus;
  deducted: { productName: string; quantity: number; unit: string }[];
  revenueCents: number;
}> {
  const allowedFrom = ALLOWED_TRANSITIONS[params.target];
  if (!allowedFrom || allowedFrom.length === 0) {
    throw errors.validation("Transição de status inválida.");
  }

  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const current = await tx.appointment.findUnique({
      where: { id: params.appointmentId },
      select: {
        id: true,
        status: true,
        startsAt: true,
        code: true,
        priceCents: true,
        usedStampRewardId: true,
        coveredBySubscriptionId: true,
        customer: { select: { name: true } },
        items: { select: { nameSnapshot: true }, take: 1 },
      },
    });

    if (!current) throw errors.notFound("Agendamento não encontrado.");

    const result = await tx.appointment.updateMany({
      where: {
        id: params.appointmentId,
        status: { in: allowedFrom },
      },
      data: {
        status: params.target,
        ...(params.target === "CANCELED"
          ? {
              canceledAt: now,
              canceledById: params.actorUserId,
              cancelReason: params.reason ?? null,
            }
          : {}),
        ...(params.target === "COMPLETED" ? { completedAt: now } : {}),
        ...(params.target === "NO_SHOW" ? { noShowAt: now } : {}),
      },
    });

    if (result.count === 0) {
      // Já estava no estado final ou em estado incompatível.
      throw new AppError(
        "INVALID_STATE",
        "Este agendamento não pode passar para o status solicitado.",
      );
    }

    /**
     * Baixa de estoque na conclusão.
     *
     * Executa DENTRO desta transação: se faltar produto, o status também
     * reverte. A guarda acima garante que a baixa acontece uma única vez
     * (clique duplo não desconta duas vezes).
     */
    let deducted: { productName: string; quantity: number; unit: string }[] = [];
    let revenueCents = 0;

    if (params.target === "COMPLETED") {
      const stockService = await import("./stock-service");
      const deductions = await stockService.deductStockForAppointment(
        tx,
        params.appointmentId,
        params.actorUserId,
      );
      deducted = deductions.map((d) => ({
        productName: d.productName,
        quantity: d.quantity,
        unit: d.unit,
      }));

      /**
       * Benefício do cartão fidelidade.
       *
       * Quando o profissional escolhe usar um corte grátis, o benefício é
       * consumido na MESMA transação e o atendimento é registrado sem cobrança.
       * Se o atendimento já tinha um benefício vinculado, ele também zera.
       */
      let coveredByBenefit =
        Boolean(current.usedStampRewardId) ||
        Boolean(current.coveredBySubscriptionId);

      const loyaltyService = await import("./loyalty-service");

      if (params.useStampRewardId && params.useSubscriptionId) {
        throw errors.validation(
          "Escolha apenas um benefício: cartão fidelidade ou assinatura.",
        );
      }

      if (params.useStampRewardId) {
        await loyaltyService.attachStampRewardToAppointment(tx, {
          appointmentId: params.appointmentId,
          rewardId: params.useStampRewardId,
          actorUserId: params.actorUserId,
        });
        coveredByBenefit = true;
      }

      if (params.useSubscriptionId) {
        const subscriptionService = await import("./subscription-service");
        await subscriptionService.attachSubscriptionToAppointment(tx, {
          appointmentId: params.appointmentId,
          subscriptionId: params.useSubscriptionId,
          actorUserId: params.actorUserId,
        });
        coveredByBenefit = true;
      }

      /**
       * Receita do atendimento.
       *
       * O pagamento pode vir da UI (forma + pago/pendente). Sem informação,
       * assume recebido em dinheiro — comportamento esperado de quem está
       * fechando o caixa no balcão.
       *
       * Atendimento coberto pelo cartão: valor zero, sem pagamento nem receita.
       */
      const financeService = await import("./finance-service");
      const income = await financeService.createIncomeForAppointment(tx, {
        appointmentId: params.appointmentId,
        appointmentCode: current.code,
        priceCents: current.priceCents,
        customerName: current.customer.name,
        serviceName: current.items[0]?.nameSnapshot ?? "Serviço",
        actorUserId: params.actorUserId,
        payment: coveredByBenefit
          ? { markPaid: true, method: "CASH", amountCents: 0 }
          : (params.payment ?? { markPaid: true, method: "CASH" }),
      });
      revenueCents = income.status === "PAID" ? income.amountCents : 0;

      // Pontos e selo só nascem com atendimento concluído e pago.
      await loyaltyService.awardAppointmentLoyalty(tx, {
        appointmentId: params.appointmentId,
        actorUserId: params.actorUserId,
      });
    }

    await tx.appointmentStatusHistory.create({
      data: {
        appointmentId: params.appointmentId,
        fromStatus: current.status,
        toStatus: params.target,
        changedById: params.actorUserId,
        reason: params.reason ?? null,
      },
    });

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      actorRole: params.actorRole,
      action: `appointment.${params.target.toLowerCase()}`,
      entity: "appointment",
      entityId: params.appointmentId,
      before: { status: current.status },
      after: {
        status: params.target,
        reason: params.reason ?? null,
        ...(deducted.length > 0 ? { stockDeducted: deducted } : {}),
        ...(revenueCents > 0 ? { revenueCents } : {}),
      },
    });

    return { status: params.target, deducted, revenueCents };
  });

  return {
    status: updated.status,
    deducted: updated.deducted,
    revenueCents: updated.revenueCents,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Cancelamento (cliente ou staff)
// ─────────────────────────────────────────────────────────────────────────────

export async function cancelAppointment(params: {
  appointmentId: string;
  requesterUserId: string;
  canManageAny: boolean;
  reason?: string | null;
}): Promise<void> {
  const settings = await getBusinessSettings();

  const appointment = await prisma.appointment.findUnique({
    where: { id: params.appointmentId },
    select: {
      id: true,
      status: true,
      startsAt: true,
      customer: { select: { userId: true } },
    },
  });

  if (!appointment) throw errors.notFound("Agendamento não encontrado.");

  const isOwner = appointment.customer.userId === params.requesterUserId;
  if (!isOwner && !params.canManageAny) {
    throw errors.notFound("Agendamento não encontrado.");
  }

  if (!BLOCKING.includes(appointment.status)) {
    throw new AppError(
      "INVALID_STATE",
      "Este agendamento não pode mais ser cancelado.",
    );
  }

  // Cliente respeita a janela mínima; staff pode sobrepor (com motivo).
  if (!params.canManageAny) {
    const minutesUntil =
      (appointment.startsAt.getTime() - Date.now()) / 60_000;
    if (minutesUntil < settings.cancelMinHours * 60) {
      throw new AppError(
        "CANCEL_WINDOW_CLOSED",
        `Cancelamentos com menos de ${settings.cancelMinHours} horas de antecedência devem ser feitos diretamente com a barbearia.`,
      );
    }
  }

  await transitionAppointment({
    appointmentId: params.appointmentId,
    target: "CANCELED",
    actorUserId: params.requesterUserId,
    actorRole: params.canManageAny ? "PROFESSIONAL" : "CLIENT",
    reason: params.reason ?? (isOwner ? "Cancelado pelo cliente" : "Cancelado pela barbearia"),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Reagendamento
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Reagendar NÃO edita o registro antigo: ele vira RESCHEDULED e um novo
 * agendamento é criado apontando para o original. O histórico fica íntegro.
 */
export async function rescheduleAppointment(params: {
  appointmentId: string;
  newStartsAt: Date;
  requesterUserId: string;
  canManageAny: boolean;
  reason?: string | null;
}): Promise<AppointmentSummary> {
  const settings = await getBusinessSettings();
  const now = new Date();

  const original = await prisma.appointment.findUnique({
    where: { id: params.appointmentId },
    select: {
      id: true,
      code: true,
      status: true,
      startsAt: true,
      professionalId: true,
      durationMin: true,
      priceCents: true,
      notes: true,
      customerId: true,
      customer: { select: { userId: true } },
      items: { select: { serviceId: true, quantity: true } },
    },
  });

  if (!original) throw errors.notFound("Agendamento não encontrado.");

  const isOwner = original.customer.userId === params.requesterUserId;
  if (!isOwner && !params.canManageAny) {
    throw errors.notFound("Agendamento não encontrado.");
  }

  if (!BLOCKING.includes(original.status)) {
    throw new AppError(
      "INVALID_STATE",
      "Somente agendamentos ativos podem ser reagendados.",
    );
  }

  if (!params.canManageAny) {
    const minutesUntil =
      (original.startsAt.getTime() - now.getTime()) / 60_000;
    if (minutesUntil < settings.rescheduleMinHours * 60) {
      throw new AppError(
        "RESCHEDULE_WINDOW_CLOSED",
        `Reagendamentos com menos de ${settings.rescheduleMinHours} horas de antecedência devem ser feitos diretamente com a barbearia.`,
      );
    }
  }

  const serviceId = original.items[0]?.serviceId;
  if (!serviceId) {
    throw errors.internal("Agendamento sem serviço associado.");
  }

  const service = await prisma.service.findUnique({
    where: { id: serviceId },
    select: {
      id: true,
      name: true,
      durationMin: true,
      priceCents: true,
      bufferBeforeMin: true,
      bufferAfterMin: true,
    },
  });

  if (!service) throw errors.internal("Serviço do agendamento não encontrado.");

  // Pré-checagem (falha rápida, fora da transação).
  await assertSlotIsBookable({
    db: prisma,
    professionalId: original.professionalId,
    service,
    startsAt: params.newStartsAt,
    settings,
    now,
    excludeAppointmentId: original.id,
  });

  const endsAt = addMinutes(params.newStartsAt, service.durationMin);
  const occupiedStart = addMinutes(params.newStartsAt, -service.bufferBeforeMin);
  const occupiedEnd = addMinutes(endsAt, service.bufferAfterMin);
  const serviceDate = localToUtc(
    toLocalDateString(params.newStartsAt, settings.timezone),
    "00:00",
    settings.timezone,
  );

  const created = await prisma.$transaction(async (tx) => {
    await lockProfessional(tx, original.professionalId);

    // Revalida dentro da transação, com o lock adquirido.
    await assertSlotIsBookable({
      db: tx,
      professionalId: original.professionalId,
      service,
      startsAt: params.newStartsAt,
      settings,
      now,
      excludeAppointmentId: original.id,
    });

    // Marca o original como reagendado (transição guardada).
    const marked = await tx.appointment.updateMany({
      where: { id: original.id, status: { in: BLOCKING } },
      data: {
        status: "RESCHEDULED",
        canceledAt: now,
        canceledById: params.requesterUserId,
        cancelReason:
          params.reason ?? "Reagendado para outro horário",
      },
    });

    if (marked.count === 0) {
      throw new AppError(
        "INVALID_STATE",
        "Este agendamento mudou de estado. Recarregue a página.",
      );
    }

    await tx.appointmentStatusHistory.create({
      data: {
        appointmentId: original.id,
        fromStatus: original.status,
        toStatus: "RESCHEDULED",
        changedById: params.requesterUserId,
        reason: params.reason ?? "Reagendado",
      },
    });

    const replacement = await tx.appointment.create({
      data: {
        code: generateCode(),
        customerId: original.customerId,
        professionalId: original.professionalId,
        status: "CONFIRMED",
        startsAt: params.newStartsAt,
        endsAt,
        serviceDate,
        durationMin: service.durationMin,
        priceCents: service.priceCents,
        bufferBeforeMin: service.bufferBeforeMin,
        bufferAfterMin: service.bufferAfterMin,
        occupiedStart,
        occupiedEnd,
        notes: original.notes,
        createdById: params.requesterUserId,
        rescheduledFromId: original.id,
        items: {
          create: {
            serviceId: service.id,
            nameSnapshot: service.name,
            durationMin: service.durationMin,
            priceCents: service.priceCents,
            quantity: 1,
          },
        },
        statusHistory: {
          create: {
            fromStatus: null,
            toStatus: "CONFIRMED",
            changedById: params.requesterUserId,
            reason: `Reagendado do agendamento ${original.code}`,
          },
        },
      },
      include: {
        customer: { select: { name: true, phone: true } },
        professional: { select: { displayName: true } },
        items: { select: { nameSnapshot: true } },
      },
    });

    await writeAuditLog(tx, {
      actorUserId: params.requesterUserId,
      actorRole: params.canManageAny ? "PROFESSIONAL" : "CLIENT",
      action: "appointment.reschedule",
      entity: "appointment",
      entityId: replacement.id,
      before: { appointmentId: original.id, startsAt: original.startsAt },
      after: {
        appointmentId: replacement.id,
        code: replacement.code,
        startsAt: replacement.startsAt,
      },
    });

    return replacement;
  });

  return toSummary(created, settings, now);
}

/** Bloqueio de horário (staff). */
export async function blockTime(params: {
  professionalId: string | null;
  startsAt: Date;
  endsAt: Date;
  reason: string;
  actorUserId: string;
  allDay?: boolean;
}): Promise<void> {
  if (params.endsAt <= params.startsAt) {
    throw errors.validation("O fim do bloqueio deve ser depois do início.");
  }

  if (!params.reason.trim()) {
    throw errors.validation("Informe o motivo do bloqueio.");
  }

  if (!params.professionalId) {
    throw errors.validation("Selecione o profissional.");
  }

  const professionalId = params.professionalId;

  await prisma.$transaction(async (tx) => {
    await lockProfessional(tx, professionalId);

    // Não permite bloquear por cima de atendimento ativo.
    const conflict = await tx.appointment.findFirst({
      where: {
        professionalId,
        status: { in: BLOCKING },
        occupiedStart: { lt: params.endsAt },
        occupiedEnd: { gt: params.startsAt },
      },
      select: { code: true },
    });

    if (conflict) {
      throw new AppError(
        "CONFLICT",
        `Existe atendimento ativo nesse intervalo (${conflict.code}). Cancele ou reagende antes de bloquear.`,
      );
    }

    const block = await tx.blockedTime.create({
      data: {
        professionalId,
        startsAt: params.startsAt,
        endsAt: params.endsAt,
        reason: params.reason.trim().slice(0, 200),
        allDay: params.allDay ?? false,
        createdById: params.actorUserId,
      },
      select: { id: true },
    });

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      actorRole: "PROFESSIONAL",
      action: "schedule.block",
      entity: "blocked_time",
      entityId: block.id,
      after: {
        startsAt: params.startsAt,
        endsAt: params.endsAt,
        reason: params.reason,
      },
    });
  });
}

export { minutesBetween };
