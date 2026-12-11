/** Formatações de apresentação — sempre no fuso da barbearia. */

import {
  formatDateTimePtBr,
  toLocalDateString,
  toLocalTimeString,
} from "@/domain/time";

export { formatCents } from "@/domain/money";

const WEEKDAYS = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** "quinta-feira, 10 de dezembro" */
export function formatLongDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    return dateStr;
  }
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return `${WEEKDAYS[weekday]}, ${day} de ${MONTHS[month - 1]}`;
}

/** "10/12/2026" */
export function formatShortDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-");
  return `${day}/${month}/${year}`;
}

/** "10/12" */
export function formatDayMonth(dateStr: string): string {
  const [, month, day] = dateStr.split("-");
  return `${day}/${month}`;
}

/** "09:00–09:30" a partir de instantes ISO, no fuso da barbearia. */
export function formatTimeRange(
  startsAtIso: string,
  endsAtIso: string,
  timezone: string,
): string {
  return `${toLocalTimeString(new Date(startsAtIso), timezone)}–${toLocalTimeString(
    new Date(endsAtIso),
    timezone,
  )}`;
}

export function formatWhen(
  startsAtIso: string,
  timezone: string,
): string {
  return formatDateTimePtBr(new Date(startsAtIso), timezone);
}

/** "45 min" | "1h" | "1h 30min" */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}min`;
}

/** "RO" — terça. Usado no seletor de dias compacto. */
export function weekdayShort(dateStr: string): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return "";
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"][weekday] ?? "";
}

export {
  formatDateTimePtBr,
  toLocalDateString,
  toLocalTimeString,
};
