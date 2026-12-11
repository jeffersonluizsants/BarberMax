/**
 * Motor de disponibilidade — regras puras, sem banco e sem HTTP.
 *
 * Responsabilidade única: dado um dia, um profissional, suas regras de
 * funcionamento e os intervalos já ocupados, devolver os horários livres.
 *
 * Por ser puro, roda igual no servidor (autoridade) e no cliente (exibição),
 * e pode ser testado exaustivamente sem infraestrutura.
 *
 * Convenção de fronteira: intervalos são SEMIABERTOS [início, fim).
 * Um atendimento que termina às 10:30 libera 10:30 para o próximo.
 */

import {
  addMinutes,
  minutesBetween,
  timeStringToMinutes,
  toLocalDateString,
  localToUtc,
} from "./time";

// ─────────────────────────────────────────────────────────────────────────────
// Tipos
// ─────────────────────────────────────────────────────────────────────────────

export type DayOpening = {
  /** 0 = domingo … 6 = sábado */
  weekday: number;
  isOpen: boolean;
  /** "09:00" */
  openTime: string;
  /** "19:00" */
  closeTime: string;
  breakStart?: string | null;
  breakEnd?: string | null;
};

export type BusyInterval = {
  start: Date;
  end: Date;
};

export type SlotRules = {
  /** Granularidade dos horários ofertados (ex.: 15 min). */
  slotGranularityMin: number;
  /** Antecedência mínima a partir de agora. */
  minLeadTimeMin: number;
  /** Quantos dias à frente é permitido agendar. */
  maxAdvanceDays: number;
};

export type SlotPolicy = {
  /** Duração do serviço em minutos. */
  durationMin: number;
  /** Pausa antes (preparação). */
  bufferBeforeMin: number;
  /** Pausa depois (limpeza). */
  bufferAfterMin: number;
};

export type FreeSlot = {
  /** Início do atendimento (sem buffer). */
  startsAt: Date;
  /** Fim do atendimento (sem buffer). */
  endsAt: Date;
  /** Início do intervalo bloqueado (com buffer antes). */
  occupiedStart: Date;
  /** Fim do intervalo bloqueado (com buffer depois). */
  occupiedEnd: Date;
  /** "14:30" no fuso da barbearia — pronto para exibir. */
  label: string;
};

export type AvailabilityInput = {
  /** Data alvo no formato "YYYY-MM-DD" (dia local, não UTC). */
  date: string;
  timezone: string;
  /** Regra geral + exceção do profissional (a mais específica vence). */
  openings: DayOpening[];
  /** Agendamentos ativos + bloqueios, já convertidos para instantes. */
  busy: BusyInterval[];
  policy: SlotPolicy;
  rules: SlotRules;
  /** Instante atual — injetado para permitir testes determinísticos. */
  now: Date;
};

// ─────────────────────────────────────────────────────────────────────────────
// Funções auxiliares (exportadas para teste)
// ─────────────────────────────────────────────────────────────────────────────

/** Dois intervalos semiabertos se sobrepõem? */
export function overlaps(a: BusyInterval, b: BusyInterval): boolean {
  return a.start < b.end && b.start < a.end;
}

/** O intervalo candidato colide com algum intervalo ocupado? */
export function collidesWithAny(
  candidate: BusyInterval,
  busy: BusyInterval[],
): boolean {
  return busy.some((interval) => overlaps(candidate, interval));
}

/**
 * Resolve o horário de funcionamento de um dia.
 *
 * Precedência: exceção do profissional > regra geral.
 * Se houver duas entradas do mesmo escopo, a última vence (útil ao montar
 * a lista com override explícito).
 */
export function resolveDayOpening(
  openings: DayOpening[],
  weekday: number,
): DayOpening | null {
  const forDay = openings.filter((o) => o.weekday === weekday);
  if (forDay.length === 0) return null;

  // A entrada sem professionalId já foi filtrada pelo chamador;
  // aqui a lista chega na ordem "geral, específica".
  return forDay[forDay.length - 1] ?? null;
}

/**
 * Converte o horário comercial de um dia em intervalos [início, fim) locais.
 * Se houver pausa (almoço), devolve dois intervalos.
 */
export function openingWindows(
  opening: DayOpening,
): { startMinutes: number; endMinutes: number }[] {
  if (!opening.isOpen) return [];

  const open = timeStringToMinutes(opening.openTime);
  const close = timeStringToMinutes(opening.closeTime);

  if (close <= open) return [];

  const hasBreak =
    opening.breakStart != null &&
    opening.breakEnd != null &&
    opening.breakStart !== "" &&
    opening.breakEnd !== "";

  if (!hasBreak) {
    return [{ startMinutes: open, endMinutes: close }];
  }

  const breakStart = timeStringToMinutes(opening.breakStart as string);
  const breakEnd = timeStringToMinutes(opening.breakEnd as string);

  // Pausa inválida ou fora do expediente: ignora a pausa em vez de
  // bloquear o dia inteiro (falha segura para a operação).
  if (
    breakEnd <= breakStart ||
    breakStart <= open ||
    breakEnd >= close
  ) {
    return [{ startMinutes: open, endMinutes: close }];
  }

  return [
    { startMinutes: open, endMinutes: breakStart },
    { startMinutes: breakEnd, endMinutes: close },
  ];
}

/** A data alvo está dentro da janela permitida de agendamento? */
export function isWithinBookingWindow(
  date: string,
  timezone: string,
  rules: SlotRules,
  now: Date,
): { allowed: boolean; reason?: "PAST" | "LEAD_TIME" | "TOO_FAR" } {
  const dayStart = localToUtc(date, "00:00", timezone);
  const dayEnd = localToUtc(date, "23:59", timezone);

  // Dia inteiro no passado
  if (dayEnd.getTime() < now.getTime()) {
    return { allowed: false, reason: "PAST" };
  }

  const maxDate = new Date(
    now.getTime() + rules.maxAdvanceDays * 24 * 60 * 60 * 1000,
  );
  if (dayStart.getTime() > maxDate.getTime()) {
    return { allowed: false, reason: "TOO_FAR" };
  }

  return { allowed: true };
}

// ─────────────────────────────────────────────────────────────────────────────
// Cálculo principal
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Calcula os horários livres de um dia.
 *
 * Regras aplicadas, nesta ordem:
 *  1. dia da semana precisa estar aberto
 *  2. o slot precisa caber inteiro na janela de funcionamento
 *  3. o slot (com buffers) não pode colidir com ocupados ou bloqueios
 *  4. o início precisa respeitar a antecedência mínima
 *  5. o slot é alinhado à granularidade a partir da abertura
 */
export function computeFreeSlots(input: AvailabilityInput): FreeSlot[] {
  const { date, timezone, openings, busy, policy, rules, now } = input;

  const windowCheck = isWithinBookingWindow(date, timezone, rules, now);
  if (!windowCheck.allowed) return [];

  const weekday = weekdayFromDateString(date);
  const opening = resolveDayOpening(openings, weekday);
  if (!opening) return [];

  const windows = openingWindows(opening);
  if (windows.length === 0) return [];

  const totalOccupied = policy.durationMin + policy.bufferBeforeMin + policy.bufferAfterMin;
  if (totalOccupied <= 0) return [];

  const earliestStart = new Date(now.getTime() + rules.minLeadTimeMin * 60_000);
  const slots: FreeSlot[] = [];
  const granularity = Math.max(1, rules.slotGranularityMin);

  for (const window of windows) {
    // Alinha o primeiro candidato à granularidade relativa à abertura.
    const windowStartUtc = localToUtc(
      date,
      minutesToClock(window.startMinutes),
      timezone,
    );
    const windowEndUtc = localToUtc(
      date,
      minutesToClock(window.endMinutes),
      timezone,
    );

    for (
      let offset = 0;
      offset + totalOccupied <= window.endMinutes - window.startMinutes;
      offset += granularity
    ) {
      const startMinutes = window.startMinutes + offset;
      const startsAt = addMinutes(windowStartUtc, offset);
      const endsAt = addMinutes(startsAt, policy.durationMin);
      const occupiedStart = addMinutes(startsAt, -policy.bufferBeforeMin);
      const occupiedEnd = addMinutes(endsAt, policy.bufferAfterMin);

      // Não ultrapassa o fechamento (inclui buffer final).
      if (occupiedEnd.getTime() > windowEndUtc.getTime()) continue;

      // O buffer de preparação também não pode começar antes da abertura:
      // não é possível preparar a loja antes de ela abrir.
      if (occupiedStart.getTime() < windowStartUtc.getTime()) continue;

      // Antecedência mínima
      if (startsAt.getTime() < earliestStart.getTime()) continue;

      // Conflito com agendamentos ou bloqueios
      const candidate: BusyInterval = {
        start: occupiedStart,
        end: occupiedEnd,
      };
      if (collidesWithAny(candidate, busy)) continue;

      slots.push({
        startsAt,
        endsAt,
        occupiedStart,
        occupiedEnd,
        label: minutesToClock(startMinutes),
      });
    }
  }

  return slots;
}

/** Verifica se um horário específico é ofertável (não apenas se está na lista). */
export function isSlotAvailable(
  input: AvailabilityInput,
  startsAt: Date,
): boolean {
  const slots = computeFreeSlots(input);
  return slots.some((slot) => slot.startsAt.getTime() === startsAt.getTime());
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers internos
// ─────────────────────────────────────────────────────────────────────────────

/** 0 = domingo … 6 = sábado, sem depender do fuso do runtime. */
export function weekdayFromDateString(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    throw new Error(`Data inválida: ${date}`);
  }
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function minutesToClock(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

/**
 * Agrupa slots por período do dia — útil para a UI mostrar
 * "Manhã / Tarde / Noite" em vez de uma lista longa.
 */
export function groupSlotsByPeriod(
  slots: FreeSlot[],
): { period: "morning" | "afternoon" | "evening"; slots: FreeSlot[] }[] {
  const groups = {
    morning: [] as FreeSlot[],
    afternoon: [] as FreeSlot[],
    evening: [] as FreeSlot[],
  };

  for (const slot of slots) {
    const hour = Number(slot.label.split(":")[0]);
    if (hour < 12) groups.morning.push(slot);
    else if (hour < 18) groups.afternoon.push(slot);
    else groups.evening.push(slot);
  }

  return [
    { period: "morning" as const, slots: groups.morning },
    { period: "afternoon" as const, slots: groups.afternoon },
    { period: "evening" as const, slots: groups.evening },
  ].filter((group) => group.slots.length > 0);
}

/**
 * Datas com pelo menos um slot livre, para o seletor de dias.
 * Evita renderizar 60 dias em que todos estão cheios.
 */
export function findAvailableDates(params: {
  from: string;
  daysAhead: number;
  timezone: string;
  openings: DayOpening[];
  busyByDate: Map<string, BusyInterval[]>;
  policy: SlotPolicy;
  rules: SlotRules;
  now: Date;
}): string[] {
  const available: string[] = [];
  const [year, month, day] = params.from.split("-").map(Number);

  if (year === undefined || month === undefined || day === undefined) {
    return available;
  }

  for (let index = 0; index < params.daysAhead; index += 1) {
    const cursor = new Date(Date.UTC(year, month - 1, day + index));
    const date = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, "0")}-${String(cursor.getUTCDate()).padStart(2, "0")}`;

    const slots = computeFreeSlots({
      date,
      timezone: params.timezone,
      openings: params.openings,
      busy: params.busyByDate.get(date) ?? [],
      policy: params.policy,
      rules: params.rules,
      now: params.now,
    });

    if (slots.length > 0) available.push(date);
  }

  return available;
}

export { minutesBetween, toLocalDateString };
