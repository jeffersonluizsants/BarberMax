import { describe, it, expect } from "vitest";
import {
  computeFreeSlots,
  isSlotAvailable,
  openingWindows,
  resolveDayOpening,
  weekdayFromDateString,
  groupSlotsByPeriod,
  isWithinBookingWindow,
  findAvailableDates,
  type AvailabilityInput,
  type DayOpening,
} from "@/domain/availability";
import { localToUtc } from "@/domain/time";

const TZ = "America/Bahia";

// 2026-12-10 é uma quinta-feira (weekday 4).
const DATE = "2026-12-10";
const WEEKDAY = 4;

const openDay = (overrides: Partial<DayOpening> = {}): DayOpening => ({
  weekday: WEEKDAY,
  isOpen: true,
  openTime: "09:00",
  closeTime: "19:00",
  breakStart: "12:00",
  breakEnd: "13:00",
  ...overrides,
});

const baseInput = (
  overrides: Partial<AvailabilityInput> = {},
): AvailabilityInput => ({
  date: DATE,
  timezone: TZ,
  openings: [openDay()],
  busy: [],
  policy: { durationMin: 30, bufferBeforeMin: 0, bufferAfterMin: 0 },
  rules: { slotGranularityMin: 30, minLeadTimeMin: 60, maxAdvanceDays: 60 },
  // "Agora" bem antes do expediente, para não interferir.
  now: localToUtc("2026-12-10", "06:00", TZ),
  ...overrides,
});

describe("availability", () => {
  describe("weekdayFromDateString", () => {
    it("calcula o dia da semana sem depender do fuso do runtime", () => {
      expect(weekdayFromDateString("2026-12-10")).toBe(4); // quinta
      expect(weekdayFromDateString("2026-12-13")).toBe(0); // domingo
      expect(weekdayFromDateString("2026-12-12")).toBe(6); // sábado
    });
  });

  describe("openingWindows", () => {
    it("devolve janela única quando não há pausa", () => {
      const windows = openingWindows(
        openDay({ breakStart: null, breakEnd: null }),
      );
      expect(windows).toEqual([{ startMinutes: 540, endMinutes: 1140 }]);
    });

    it("divide em duas janelas quando há almoço", () => {
      const windows = openingWindows(openDay());
      expect(windows).toEqual([
        { startMinutes: 540, endMinutes: 720 }, // 09:00–12:00
        { startMinutes: 780, endMinutes: 1140 }, // 13:00–19:00
      ]);
    });

    it("dia fechado não tem janelas", () => {
      expect(openingWindows(openDay({ isOpen: false }))).toEqual([]);
    });

    it("ignora pausa inválida em vez de bloquear o dia", () => {
      const windows = openingWindows(
        openDay({ breakStart: "20:00", breakEnd: "21:00" }),
      );
      expect(windows).toEqual([{ startMinutes: 540, endMinutes: 1140 }]);
    });

    it("fechamento antes da abertura é rejeitado", () => {
      expect(
        openingWindows(openDay({ openTime: "19:00", closeTime: "09:00" })),
      ).toEqual([]);
    });
  });

  describe("resolveDayOpening", () => {
    it("usa a entrada mais específica (última) quando há mais de uma", () => {
      const general = openDay({ openTime: "09:00" });
      const specific = openDay({ openTime: "10:00" });
      expect(resolveDayOpening([general, specific], WEEKDAY)?.openTime).toBe("10:00");
    });

    it("retorna null para dia sem configuração", () => {
      expect(resolveDayOpening([openDay()], 0)).toBeNull();
    });
  });

  describe("computeFreeSlots", () => {
    it("gera slots alinhados à granularidade, respeitando o almoço", () => {
      const slots = computeFreeSlots(baseInput());
      const labels = slots.map((s) => s.label);

      expect(labels[0]).toBe("09:00");
      expect(labels).toContain("11:30");
      // 12:00–13:00 é pausa: nada deve começar nesse intervalo.
      expect(labels).not.toContain("12:00");
      expect(labels).not.toContain("12:30");
      expect(labels).toContain("13:00");
      expect(labels).toContain("18:30");
      // O último atendimento de 30 min deve terminar até 19:00.
      expect(labels).not.toContain("19:00");
    });

    it("não oferta horário que invadiria o fechamento", () => {
      const slots = computeFreeSlots(
        baseInput({
          policy: { durationMin: 60, bufferBeforeMin: 0, bufferAfterMin: 0 },
        }),
      );
      const last = slots[slots.length - 1];
      expect(last?.label).toBe("18:00");
      expect(last?.endsAt).toEqual(localToUtc(DATE, "19:00", TZ));
    });

    it("respeita agendamento existente", () => {
      const busy = [
        {
          start: localToUtc(DATE, "10:00", TZ),
          end: localToUtc(DATE, "10:30", TZ),
        },
      ];
      const labels = computeFreeSlots(baseInput({ busy })).map((s) => s.label);
      expect(labels).not.toContain("10:00");
      expect(labels).toContain("09:30");
      expect(labels).toContain("10:30");
    });

    it("respeita bloqueio de horário", () => {
      const busy = [
        {
          start: localToUtc(DATE, "14:00", TZ),
          end: localToUtc(DATE, "16:00", TZ),
        },
      ];
      const labels = computeFreeSlots(baseInput({ busy })).map((s) => s.label);
      expect(labels).toContain("13:30");
      expect(labels).not.toContain("14:00");
      expect(labels).not.toContain("15:30");
      expect(labels).toContain("16:00");
    });

    it("inclui buffers no intervalo bloqueado", () => {
      // Serviço 30 min + 15 antes + 15 depois = 60 min ocupados.
      const busy = [
        {
          start: localToUtc(DATE, "10:00", TZ),
          end: localToUtc(DATE, "11:00", TZ),
        },
      ];
      const slots = computeFreeSlots(
        baseInput({
          busy,
          policy: { durationMin: 30, bufferBeforeMin: 15, bufferAfterMin: 15 },
        }),
      );
      const labels = slots.map((s) => s.label);

      // Um slot às 09:30 ocuparia 09:15–10:15 → conflito.
      expect(labels).not.toContain("09:30");
      // 09:00 precisaria de buffer às 08:45, antes da abertura → não ofertado.
      expect(labels).not.toContain("09:00");
      // 10:30 ocuparia 10:15–11:15, invadindo o intervalo ocupado até 11:00.
      expect(labels).not.toContain("10:30");
      // 11:30 invadiria o fechamento da janela da manhã (12:00).
      expect(labels).not.toContain("11:30");
      // Com buffers de 15 min, a manhã inteira fica inviável.
      // Após a pausa, 13:00 precisaria de buffer às 12:45 (ainda na pausa),
      // então o primeiro horário livre é 13:30.
      expect(labels[0]).toBe("13:30");
    });

    it("buffer de preparação nunca começa antes da abertura", () => {
      const slots = computeFreeSlots(
        baseInput({
          policy: { durationMin: 30, bufferBeforeMin: 20, bufferAfterMin: 0 },
          rules: { slotGranularityMin: 15, minLeadTimeMin: 0, maxAdvanceDays: 60 },
          openings: [openDay({ breakStart: null, breakEnd: null })],
          now: localToUtc(DATE, "06:00", TZ),
        }),
      );
      // 09:00 e 09:15 precisariam de buffer antes das 09:00.
      expect(slots.map((s) => s.label)).not.toContain("09:00");
      expect(slots.map((s) => s.label)).not.toContain("09:15");
      // Primeiro horário ofertável: 09:30 (buffer começa exatamente na abertura).
      expect(slots.map((s) => s.label)).toContain("09:30");
    });

    it("dia fechado não gera slots", () => {
      const slots = computeFreeSlots(
        baseInput({ openings: [openDay({ isOpen: false })] }),
      );
      expect(slots).toHaveLength(0);
    });

    it("dia sem configuração não gera slots", () => {
      expect(computeFreeSlots(baseInput({ openings: [] }))).toHaveLength(0);
    });

    it("respeita antecedência mínima", () => {
      // Agora são 09:00; antecedência de 60 min ⇒ primeiro slot às 10:00.
      const slots = computeFreeSlots(
        baseInput({ now: localToUtc(DATE, "09:00", TZ) }),
      );
      expect(slots[0]?.label).toBe("10:00");
    });

    it("dia passado não gera slots", () => {
      const slots = computeFreeSlots(
        baseInput({ now: localToUtc("2026-12-11", "08:00", TZ) }),
      );
      expect(slots).toHaveLength(0);
    });

    it("data além do limite de antecedência não gera slots", () => {
      const slots = computeFreeSlots(
        baseInput({
          now: localToUtc("2026-09-01", "08:00", TZ),
          rules: { slotGranularityMin: 30, minLeadTimeMin: 60, maxAdvanceDays: 30 },
        }),
      );
      expect(slots).toHaveLength(0);
    });

    it("dia totalmente ocupado não gera slots", () => {
      const busy = [
        {
          start: localToUtc(DATE, "09:00", TZ),
          end: localToUtc(DATE, "19:00", TZ),
        },
      ];
      expect(computeFreeSlots(baseInput({ busy }))).toHaveLength(0);
    });

    it("intervalos são semiabertos: fim == próximo início é permitido", () => {
      const busy = [
        {
          start: localToUtc(DATE, "09:00", TZ),
          end: localToUtc(DATE, "10:00", TZ),
        },
      ];
      const labels = computeFreeSlots(baseInput({ busy })).map((s) => s.label);
      expect(labels).toContain("10:00");
    });

    it("slots começam na abertura mesmo com granularidade ímpar", () => {
      const slots = computeFreeSlots(
        baseInput({
          openings: [openDay({ openTime: "09:07", breakStart: null, breakEnd: null })],
          rules: { slotGranularityMin: 15, minLeadTimeMin: 0, maxAdvanceDays: 60 },
          now: localToUtc(DATE, "06:00", TZ),
        }),
      );
      expect(slots[0]?.label).toBe("09:07");
    });
  });

  describe("isSlotAvailable", () => {
    it("confirma um horário ofertado", () => {
      const input = baseInput();
      expect(isSlotAvailable(input, localToUtc(DATE, "09:00", TZ))).toBe(true);
    });

    it("recusa horário durante a pausa", () => {
      const input = baseInput();
      expect(isSlotAvailable(input, localToUtc(DATE, "12:00", TZ))).toBe(false);
    });

    it("recusa horário fora do expediente", () => {
      const input = baseInput();
      expect(isSlotAvailable(input, localToUtc(DATE, "20:00", TZ))).toBe(false);
    });
  });

  describe("isWithinBookingWindow", () => {
    const rules = { slotGranularityMin: 30, minLeadTimeMin: 60, maxAdvanceDays: 30 };

    it("aceita hoje e datas próximas", () => {
      const now = localToUtc("2026-12-10", "08:00", TZ);
      expect(isWithinBookingWindow("2026-12-10", TZ, rules, now).allowed).toBe(true);
      expect(isWithinBookingWindow("2026-12-20", TZ, rules, now).allowed).toBe(true);
    });

    it("rejeita passado", () => {
      const now = localToUtc("2026-12-10", "08:00", TZ);
      const result = isWithinBookingWindow("2026-12-01", TZ, rules, now);
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe("PAST");
    });

    it("rejeita além do limite", () => {
      const now = localToUtc("2026-12-10", "08:00", TZ);
      const result = isWithinBookingWindow("2027-03-01", TZ, rules, now);
      expect(result.allowed).toBe(false);
      expect(result.reason).toBe("TOO_FAR");
    });
  });

  describe("groupSlotsByPeriod", () => {
    it("separa manhã, tarde e noite", () => {
      const slots = computeFreeSlots(baseInput());
      const groups = groupSlotsByPeriod(slots);
      const periods = groups.map((g) => g.period);

      expect(periods).toEqual(["morning", "afternoon", "evening"]);
      expect(groups[0]?.slots.every((s) => Number(s.label.split(":")[0]) < 12)).toBe(true);
      expect(groups[1]?.slots.every((s) => Number(s.label.split(":")[0]) >= 12 && Number(s.label.split(":")[0]) < 18)).toBe(true);
      expect(groups[2]?.slots.every((s) => Number(s.label.split(":")[0]) >= 18)).toBe(true);
    });
  });

  describe("findAvailableDates", () => {
    it("lista apenas datas com vaga", () => {
      const dates = findAvailableDates({
        from: DATE,
        daysAhead: 7,
        timezone: TZ,
        openings: [
          openDay(),
          openDay({ weekday: 5 }),
          openDay({ weekday: 6 }),
          openDay({ weekday: 0, isOpen: false }),
        ],
        busyByDate: new Map(),
        policy: { durationMin: 30, bufferBeforeMin: 0, bufferAfterMin: 0 },
        rules: { slotGranularityMin: 30, minLeadTimeMin: 0, maxAdvanceDays: 60 },
        now: localToUtc(DATE, "06:00", TZ),
      });

      expect(dates).toContain(DATE);
      // 13/12/2026 é domingo (fechado).
      expect(dates).not.toContain("2026-12-13");
    });
  });
});
