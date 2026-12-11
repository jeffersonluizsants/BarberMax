import { describe, it, expect } from "vitest";
import { resolvePeriod } from "@/domain/finance";

/**
 * Janelas de período financeiro.
 *
 * O ponto delicado: os limites são instantes UTC calculados a partir do dia
 * local da barbearia. Um erro de 3h aqui faria o faturamento "de hoje" incluir
 * vendas de ontem à noite — ou perder as da madrugada.
 */

const TZ = "America/Bahia";

describe("resolvePeriod", () => {
  // Quinta-feira, 10/12/2026, 15:00 na Bahia (18:00 UTC).
  const now = new Date("2026-12-10T18:00:00.000Z");

  it("dia: cobre 00:00–23:59 local em UTC", () => {
    const period = resolvePeriod("day", TZ, now);

    expect(period.startDate).toBe("2026-12-10");
    expect(period.endDate).toBe("2026-12-10");
    // 00:00 Bahia = 03:00 UTC
    expect(period.start.toISOString()).toBe("2026-12-10T03:00:00.000Z");
    // 23:59:59 Bahia = 02:59:59 UTC do dia seguinte
    expect(period.end.toISOString()).toBe("2026-12-11T02:59:59.000Z");
  });

  it("semana: começa no domingo e termina no sábado", () => {
    const period = resolvePeriod("week", TZ, now);

    expect(period.startDate).toBe("2026-12-06"); // domingo
    expect(period.endDate).toBe("2026-12-12"); // sábado
  });

  it("mês: do primeiro ao último dia", () => {
    const period = resolvePeriod("month", TZ, now);

    expect(period.startDate).toBe("2026-12-01");
    expect(period.endDate).toBe("2026-12-31");
    expect(period.label).toContain("dezembro");
  });

  it("mês de fevereiro respeita ano bissexto", () => {
    const leap = resolvePeriod("month", TZ, new Date("2028-02-15T12:00:00.000Z"));
    expect(leap.startDate).toBe("2028-02-01");
    expect(leap.endDate).toBe("2028-02-29");
  });

  it("ano: 1º de janeiro a 31 de dezembro", () => {
    const period = resolvePeriod("year", TZ, now);

    expect(period.startDate).toBe("2026-01-01");
    expect(period.endDate).toBe("2026-12-31");
    expect(period.label).toBe("2026");
  });

  it("inclui a virada do dia local, não a do UTC", () => {
    // 22:30 Bahia do dia 10 = 01:30 UTC do dia 11.
    const lateNight = new Date("2026-12-11T01:30:00.000Z");
    const period = resolvePeriod("day", TZ, lateNight);

    // Ainda é dia 10 na barbearia.
    expect(period.startDate).toBe("2026-12-10");
  });

  it("todas as janelas têm início antes do fim", () => {
    for (const key of ["day", "week", "month", "year"] as const) {
      const period = resolvePeriod(key, TZ, now);
      expect(period.start.getTime()).toBeLessThan(period.end.getTime());
    }
  });
});
