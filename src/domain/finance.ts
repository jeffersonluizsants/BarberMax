/**
 * Regras puras de período financeiro.
 *
 * Cálculo de janelas de tempo e agregação de série — sem banco, sem HTTP.
 * O serviço de servidor usa estas funções para montar consultas e gráficos.
 */

import { addDaysToDateString, localToUtc, toLocalDateString } from "./time";
import { weekRange } from "./calendar";

export type PeriodKey = "day" | "week" | "month" | "year";

export type PeriodWindow = {
  key: PeriodKey;
  /** Instantes UTC que delimitam o período (inclusive). */
  start: Date;
  end: Date;
  /** Datas locais "YYYY-MM-DD". */
  startDate: string;
  endDate: string;
  label: string;
};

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

export function monthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-");
  return `${MONTH_NAMES[Number(month) - 1] ?? ""} de ${year}`;
}

export function lastDayOfMonth(monthStart: string): string {
  return addDaysToDateString(`${monthStart.slice(0, 7)}-01`, 31).slice(0, 8) + "01" === ""
    ? monthStart
    : addDaysToDateString(
        addDaysToDateString(`${monthStart.slice(0, 7)}-01`, 32).slice(0, 8) + "01",
        -1,
      );
}

/**
 * Janela do período no fuso da barbearia.
 *
 * Regra: o "dia" é o dia local, não o dia UTC. Um lançamento às 22:30 na Bahia
 * pertence ao dia local, mesmo sendo 01:30 UTC do dia seguinte.
 */
export function resolvePeriod(
  period: PeriodKey,
  timezone: string,
  now = new Date(),
): PeriodWindow {
  const today = toLocalDateString(now, timezone);
  let startDate = today;
  let endDate = today;
  let label = "";

  if (period === "day") {
    label = "Hoje";
  } else if (period === "week") {
    const range = weekRange(today);
    startDate = range.start;
    endDate = range.end;
    label = range.label;
  } else if (period === "month") {
    startDate = `${today.slice(0, 7)}-01`;
    endDate = lastDayOfMonth(startDate);
    label = monthLabel(today.slice(0, 7));
  } else {
    startDate = `${today.slice(0, 4)}-01-01`;
    endDate = `${today.slice(0, 4)}-12-31`;
    label = today.slice(0, 4);
  }

  return {
    key: period,
    start: localToUtc(startDate, "00:00:00", timezone),
    end: localToUtc(endDate, "23:59:59", timezone),
    startDate,
    endDate,
    label,
  };
}

/** Mês anterior ao atual, para comparação. */
export function previousMonthWindow(timezone: string, now: Date): PeriodWindow {
  const today = toLocalDateString(now, timezone);
  const [yearStr, monthStr] = today.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);

  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const startDate = `${prevYear}-${String(prevMonth).padStart(2, "0")}-01`;
  const endDate = lastDayOfMonth(startDate);

  return {
    key: "month",
    start: localToUtc(startDate, "00:00:00", timezone),
    end: localToUtc(endDate, "23:59:59", timezone),
    startDate,
    endDate,
    label: monthLabel(startDate.slice(0, 7)),
  };
}

export type SeriesPoint = {
  date: string;
  income: number;
  expense: number;
};

/**
 * Monta a série diária de receitas/despesas.
 *
 * Pré-popula todos os dias do período para o gráfico não ter buracos entre
 * dias sem movimento.
 */
export function buildDailySeries(
  transactions: { type: "INCOME" | "EXPENSE"; amountCents: number; paidAt: Date | null }[],
  window: PeriodWindow,
  timezone: string,
  maxDays = 400,
): SeriesPoint[] {
  const buckets = new Map<string, { income: number; expense: number }>();

  let cursor = window.startDate;
  for (let i = 0; i < maxDays; i += 1) {
    buckets.set(cursor, { income: 0, expense: 0 });
    if (cursor >= window.endDate) break;
    cursor = addDaysToDateString(cursor, 1);
  }

  for (const transaction of transactions) {
    if (!transaction.paidAt) continue;
    const date = toLocalDateString(transaction.paidAt, timezone);
    const bucket = buckets.get(date);
    if (!bucket) continue;

    if (transaction.type === "INCOME") bucket.income += transaction.amountCents;
    else bucket.expense += transaction.amountCents;
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, ...value }));
}

/** Variação percentual entre dois valores (0 quando não há base). */
export function percentChange(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}
