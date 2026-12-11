/**
 * Utilitários de tempo com fuso horário explícito.
 *
 * Estratégia:
 *  · O banco guarda `timestamptz` (instante absoluto, UTC).
 *  · Toda regra de negócio que fala em "dia", "hora de abertura" ou
 *    "semana" é resolvida no fuso da barbearia (America/Bahia).
 *  · Nunca usar `new Date().getHours()` — isso depende do fuso do servidor,
 *    que na Vercel é UTC.
 */

export const DEFAULT_TIMEZONE = "America/Bahia";

/** Offset (ms) do fuso em relação a UTC, no instante informado. */
function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const parts = dtf.formatToParts(date);
  const get = (type: string): number => {
    const part = parts.find((p) => p.type === type);
    if (!part) throw new Error(`Fuso inválido: ${timeZone}`);
    return Number(part.value);
  };

  const asIfUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );

  // Diferença entre "o que o relógio local marca" e o instante real.
  return asIfUtc - date.getTime();
}

export type LocalDateParts = {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number; // 0 = domingo … 6 = sábado
};

/** Decompõe um instante nos componentes do calendário local. */
export function toLocalParts(
  date: Date,
  timeZone = DEFAULT_TIMEZONE,
): LocalDateParts {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
  });

  const parts = dtf.formatToParts(date);
  const get = (type: string): string => {
    const part = parts.find((p) => p.type === type);
    if (!part) throw new Error(`Fuso inválido: ${timeZone}`);
    return part.value;
  };

  const weekdayMap: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };

  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")),
    minute: Number(get("minute")),
    second: Number(get("second")),
    weekday: weekdayMap[get("weekday")] ?? 0,
  };
}

/** "2026-12-09" no fuso informado — é o formato de `service_date`. */
export function toLocalDateString(
  date: Date,
  timeZone = DEFAULT_TIMEZONE,
): string {
  const { year, month, day } = toLocalParts(date, timeZone);
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

/** "14:30" no fuso informado. */
export function toLocalTimeString(
  date: Date,
  timeZone = DEFAULT_TIMEZONE,
): string {
  const { hour, minute } = toLocalParts(date, timeZone);
  return `${pad(hour, 2)}:${pad(minute, 2)}`;
}

/**
 * Converte uma data/hora de parede local ("2026-12-09", "14:30") no fuso
 * informado para o instante UTC correspondente.
 *
 * Usa iteração porque o offset depende do instante (horário de verão em
 * outros fusos). Converge em 1–2 passos.
 */
export function localToUtc(
  dateStr: string,
  timeStr = "00:00",
  timeZone = DEFAULT_TIMEZONE,
): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  const parts = timeStr.split(":").map(Number);
  const hh = parts[0];
  const mm = parts[1] ?? 0;
  // Segundos são opcionais: "23:59:59" precisa ser respeitado, senão o fim
  // de um período perderia os últimos 59 segundos do dia.
  const ss = parts[2] ?? 0;

  if (
    y === undefined || m === undefined || d === undefined ||
    hh === undefined ||
    [y, m, d, hh, mm, ss].some((n) => Number.isNaN(n))
  ) {
    throw new Error(`Data/hora inválida: "${dateStr} ${timeStr}"`);
  }

  // Primeira estimativa: trata a hora local como se fosse UTC.
  let guess = Date.UTC(y, m - 1, d, hh, mm, ss, 0);
  let offset = getTimeZoneOffsetMs(new Date(guess), timeZone);

  // Refina: o offset pode mudar no instante correto.
  guess = Date.UTC(y, m - 1, d, hh, mm, ss, 0) - offset;
  const refinedOffset = getTimeZoneOffsetMs(new Date(guess), timeZone);

  if (refinedOffset !== offset) {
    guess = Date.UTC(y, m - 1, d, hh, mm, ss, 0) - refinedOffset;
  }

  return new Date(guess);
}

/** Início do dia local (00:00) como instante UTC. */
export function startOfLocalDay(date: Date, timeZone = DEFAULT_TIMEZONE): Date {
  return localToUtc(toLocalDateString(date, timeZone), "00:00", timeZone);
}

/** Início do dia seguinte ao dia local (exclusivo). */
export function endOfLocalDay(date: Date, timeZone = DEFAULT_TIMEZONE): Date {
  const dateStr = toLocalDateString(date, timeZone);
  return localToUtc(addDaysToDateString(dateStr, 1), "00:00", timeZone);
}

/** Soma dias a "YYYY-MM-DD" sem depender do fuso do runtime. */
export function addDaysToDateString(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (y === undefined || m === undefined || d === undefined) {
    throw new Error(`Data inválida: ${dateStr}`);
  }
  const base = new Date(Date.UTC(y, m - 1, d));
  base.setUTCDate(base.getUTCDate() + days);
  return `${pad(base.getUTCFullYear(), 4)}-${pad(base.getUTCMonth() + 1, 2)}-${pad(base.getUTCDate(), 2)}`;
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

/** Diferença em minutos (positiva se `to` for depois de `from`). */
export function minutesBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 60_000);
}

/** "14:30" → 870 (minutos desde a meia-noite). */
export function timeStringToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  if (h === undefined || m === undefined || Number.isNaN(h) || Number.isNaN(m)) {
    throw new Error(`Hora inválida: ${time}`);
  }
  return h * 60 + m;
}

/** 870 → "14:30" */
export function minutesToTimeString(minutes: number): string {
  const total = ((minutes % 1440) + 1440) % 1440;
  return `${pad(Math.floor(total / 60), 2)}:${pad(total % 60, 2)}`;
}

/** Arredonda para cima no múltiplo de granularidade (slot de 15 min). */
export function ceilToGranularity(minutes: number, granularity: number): number {
  if (granularity <= 0) return minutes;
  return Math.ceil(minutes / granularity) * granularity;
}

/** Formata instante para exibição: "09/12/2026 às 14:30". */
export function formatDateTimePtBr(
  date: Date,
  timeZone = DEFAULT_TIMEZONE,
): string {
  const { year, month, day, hour, minute } = toLocalParts(date, timeZone);
  return `${pad(day, 2)}/${pad(month, 2)}/${year} às ${pad(hour, 2)}:${pad(minute, 2)}`;
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, "0");
}
