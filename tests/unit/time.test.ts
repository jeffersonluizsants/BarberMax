import { describe, it, expect } from "vitest";
import {
  localToUtc,
  toLocalDateString,
  toLocalTimeString,
  toLocalParts,
  addDaysToDateString,
  timeStringToMinutes,
  minutesToTimeString,
  ceilToGranularity,
  minutesBetween,
  addMinutes,
} from "@/domain/time";

const TZ = "America/Bahia"; // UTC-3, sem horário de verão desde 2019

describe("time", () => {
  describe("localToUtc", () => {
    it("converte hora local da Bahia para UTC (UTC-3)", () => {
      const date = localToUtc("2026-12-10", "14:30", TZ);
      expect(date.toISOString()).toBe("2026-12-10T17:30:00.000Z");
    });

    it("meia-noite local vira 03:00 UTC", () => {
      const date = localToUtc("2026-01-01", "00:00", TZ);
      expect(date.toISOString()).toBe("2026-01-01T03:00:00.000Z");
    });

    it("rejeita data inválida", () => {
      expect(() => localToUtc("10/12/2026", "14:30", TZ)).toThrow();
    });
  });

  describe("toLocalDateString / toLocalTimeString", () => {
    it("usa o dia local, não o dia UTC", () => {
      // 2026-12-11 01:30 UTC = 2026-12-10 22:30 na Bahia
      const instant = new Date("2026-12-11T01:30:00.000Z");
      expect(toLocalDateString(instant, TZ)).toBe("2026-12-10");
      expect(toLocalTimeString(instant, TZ)).toBe("22:30");
    });

    it("não desloca horários no meio do dia", () => {
      const instant = new Date("2026-12-10T17:30:00.000Z");
      expect(toLocalDateString(instant, TZ)).toBe("2026-12-10");
      expect(toLocalTimeString(instant, TZ)).toBe("14:30");
    });
  });

  describe("round-trip", () => {
    it("ida e volta preserva o instante", () => {
      const original = new Date("2026-07-15T12:00:00.000Z");
      const dateStr = toLocalDateString(original, TZ);
      const timeStr = toLocalTimeString(original, TZ);
      const rebuilt = localToUtc(dateStr, timeStr, TZ);
      expect(rebuilt.getTime()).toBe(original.getTime());
    });
  });

  describe("toLocalParts", () => {
    it("decompõe corretamente e calcula o dia da semana", () => {
      const parts = toLocalParts(new Date("2026-12-10T17:30:00.000Z"), TZ);
      expect(parts).toMatchObject({
        year: 2026,
        month: 12,
        day: 10,
        hour: 14,
        minute: 30,
      });
      // 10/12/2026 é uma quinta-feira.
      expect(parts.weekday).toBe(4);
    });
  });

  describe("addDaysToDateString", () => {
    it("avança dias corretamente", () => {
      expect(addDaysToDateString("2026-12-31", 1)).toBe("2027-01-01");
      expect(addDaysToDateString("2026-02-28", 1)).toBe("2026-03-01");
    });

    it("considera ano bissexto", () => {
      expect(addDaysToDateString("2028-02-28", 1)).toBe("2028-02-29");
    });

    it("retrocede dias", () => {
      expect(addDaysToDateString("2026-03-01", -1)).toBe("2026-02-28");
    });
  });

  describe("conversão de horários", () => {
    it("converte string para minutos e volta", () => {
      expect(timeStringToMinutes("00:00")).toBe(0);
      expect(timeStringToMinutes("14:30")).toBe(870);
      expect(minutesToTimeString(870)).toBe("14:30");
      expect(minutesToTimeString(0)).toBe("00:00");
    });

    it("rejeita hora inválida", () => {
      expect(() => timeStringToMinutes("xx:yy")).toThrow();
    });
  });

  describe("ceilToGranularity", () => {
    it("arredonda para cima no slot de 15 minutos", () => {
      expect(ceilToGranularity(871, 15)).toBe(885);
      expect(ceilToGranularity(870, 15)).toBe(870);
      expect(ceilToGranularity(1, 30)).toBe(30);
    });
  });

  describe("duração", () => {
    it("calcula intervalo entre instantes", () => {
      const start = new Date("2026-12-10T17:30:00.000Z");
      const end = addMinutes(start, 45);
      expect(minutesBetween(start, end)).toBe(45);
    });
  });
});
