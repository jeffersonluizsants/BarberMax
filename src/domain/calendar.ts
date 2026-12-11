/**
 * Cálculos de calendário para as visões de agenda.
 *
 * Tudo opera sobre strings "YYYY-MM-DD" (dia local), sem depender do fuso do
 * runtime. A conversão para instantes UTC acontece só na consulta ao banco.
 */

import { addDaysToDateString } from "./time";
import { weekdayFromDateString } from "./availability";

export type CalendarRange = {
  /** Primeiro dia do intervalo (inclusive). */
  start: string;
  /** Último dia do intervalo (inclusive). */
  end: string;
  /** Todos os dias do intervalo, em ordem. */
  days: string[];
  /** Rótulo curto para o cabeçalho. */
  label: string;
};

const WEEKDAY_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

const MONTH_NAMES = [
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

/** Lista os dias entre duas datas, inclusive. */
export function daysBetween(start: string, end: string): string[] {
  const days: string[] = [];
  let cursor = start;
  // Guarda de segurança: nunca mais que 400 dias.
  for (let i = 0; i < 400; i += 1) {
    days.push(cursor);
    if (cursor === end) break;
    cursor = addDaysToDateString(cursor, 1);
  }
  return days;
}

/**
 * Semana que contém a data. Começa no domingo por padrão (padrão brasileiro
 * de calendário), configurável.
 */
export function weekRange(date: string, weekStartsOn = 0): CalendarRange {
  const weekday = weekdayFromDateString(date);
  const delta = (weekday - weekStartsOn + 7) % 7;
  const start = addDaysToDateString(date, -delta);
  const end = addDaysToDateString(start, 6);

  const firstDay = Number(start.slice(8, 10));
  const lastDay = Number(end.slice(8, 10));
  const startMonth = MONTH_NAMES[Number(start.slice(5, 7)) - 1] ?? "";
  const endMonth = MONTH_NAMES[Number(end.slice(5, 7)) - 1] ?? "";

  const label =
    start.slice(0, 7) === end.slice(0, 7)
      ? `${firstDay}–${lastDay} de ${startMonth} de ${start.slice(0, 4)}`
      : `${firstDay} de ${startMonth} – ${lastDay} de ${endMonth} de ${end.slice(0, 4)}`;

  return { start, end, days: daysBetween(start, end), label };
}

/**
 * Grade do mês (6 semanas × 7 dias) que contém a data.
 * Inclui dias do mês anterior/seguinte para completar as semanas.
 */
export function monthGridRange(date: string, weekStartsOn = 0): CalendarRange {
  const [yearStr, monthStr] = date.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);

  const firstOfMonth = `${yearStr}-${monthStr}-01`;
  const lastOfMonth = addDaysToDateString(
    addDaysToDateString(`${yearStr}-${monthStr}-01`, 32).slice(0, 8) + "01",
    -1,
  );

  const firstWeekday = weekdayFromDateString(firstOfMonth);
  const leading = (firstWeekday - weekStartsOn + 7) % 7;
  const start = addDaysToDateString(firstOfMonth, -leading);

  const lastWeekday = weekdayFromDateString(lastOfMonth);
  const trailing = (6 - ((lastWeekday - weekStartsOn + 7) % 7));
  const end = addDaysToDateString(lastOfMonth, trailing);

  return {
    start,
    end,
    days: daysBetween(start, end),
    label: `${MONTH_NAMES[month - 1] ?? ""} de ${year}`,
  };
}

/** Navega meses: delta = -1 (anterior), +1 (próximo). */
export function shiftMonth(date: string, delta: number): string {
  const [yearStr, monthStr] = date.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);

  const total = year * 12 + (month - 1) + delta;
  const newYear = Math.floor(total / 12);
  const newMonth = (total % 12) + 1;

  return `${newYear}-${String(newMonth).padStart(2, "0")}-01`;
}

/** Rótulo de dia da semana curto: "seg". */
export function weekdayLabel(date: string): string {
  return WEEKDAY_SHORT[weekdayFromDateString(date)] ?? "";
}

/** O dia pertence ao mês de referência? (para esmaecer dias fora do mês) */
export function isSameMonth(date: string, reference: string): boolean {
  return date.slice(0, 7) === reference.slice(0, 7);
}

export { MONTH_NAMES, WEEKDAY_SHORT };
