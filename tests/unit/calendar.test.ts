import { describe, it, expect } from "vitest";
import {
  daysBetween,
  weekRange,
  monthGridRange,
  shiftMonth,
  isSameMonth,
  weekdayLabel,
} from "@/domain/calendar";

describe("calendar", () => {
  describe("daysBetween", () => {
    it("inclui início e fim", () => {
      expect(daysBetween("2026-12-10", "2026-12-12")).toEqual([
        "2026-12-10",
        "2026-12-11",
        "2026-12-12",
      ]);
    });

    it("um único dia devolve um item", () => {
      expect(daysBetween("2026-12-10", "2026-12-10")).toEqual(["2026-12-10"]);
    });

    it("atravessa a virada do mês e do ano", () => {
      expect(daysBetween("2026-12-30", "2027-01-02")).toEqual([
        "2026-12-30",
        "2026-12-31",
        "2027-01-01",
        "2027-01-02",
      ]);
    });
  });

  describe("weekRange", () => {
    it("começa no domingo e termina no sábado", () => {
      // 2026-12-10 é quinta-feira.
      const range = weekRange("2026-12-10");

      expect(range.start).toBe("2026-12-06"); // domingo
      expect(range.end).toBe("2026-12-12"); // sábado
      expect(range.days).toHaveLength(7);
      expect(range.days[0]).toBe("2026-12-06");
      expect(range.days[6]).toBe("2026-12-12");
    });

    it("domingo pertence à própria semana", () => {
      const range = weekRange("2026-12-06");
      expect(range.start).toBe("2026-12-06");
    });

    it("gera rótulo legível", () => {
      const range = weekRange("2026-12-10");
      expect(range.label).toContain("dezembro");
      expect(range.label).toContain("2026");
    });
  });

  describe("monthGridRange", () => {
    it("cobre o mês inteiro com semanas completas", () => {
      const range = monthGridRange("2026-12-15");

      expect(range.days.length % 7).toBe(0);
      expect(range.days).toContain("2026-12-01");
      expect(range.days).toContain("2026-12-31");
      // Múltiplo de 7 e começa num domingo.
      expect(range.days[0]).toBe("2026-11-29");
      expect(new Date(`${range.days[0]}T00:00:00Z`).getUTCDay()).toBe(0);
    });

    it("fevereiro de ano bissexto inclui o dia 29", () => {
      const range = monthGridRange("2028-02-10");
      expect(range.days).toContain("2028-02-29");
    });

    it("rótulo traz mês e ano", () => {
      expect(monthGridRange("2026-03-01").label).toBe("março de 2026");
    });
  });

  describe("shiftMonth", () => {
    it("avança e retrocede meses", () => {
      expect(shiftMonth("2026-12-10", 1)).toBe("2027-01-01");
      expect(shiftMonth("2026-01-15", -1)).toBe("2025-12-01");
      expect(shiftMonth("2026-06-30", 0)).toBe("2026-06-01");
    });

    it("atravessa múltiplos anos", () => {
      expect(shiftMonth("2026-11-01", 14)).toBe("2028-01-01");
    });
  });

  describe("isSameMonth", () => {
    it("compara mês e ano", () => {
      expect(isSameMonth("2026-12-31", "2026-12-01")).toBe(true);
      expect(isSameMonth("2026-11-30", "2026-12-01")).toBe(false);
      expect(isSameMonth("2027-12-01", "2026-12-01")).toBe(false);
    });
  });

  describe("weekdayLabel", () => {
    it("devolve abreviação em português", () => {
      expect(weekdayLabel("2026-12-10")).toBe("qui");
      expect(weekdayLabel("2026-12-13")).toBe("dom");
      expect(weekdayLabel("2026-12-12")).toBe("sáb");
    });
  });
});
