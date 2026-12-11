import { describe, it, expect } from "vitest";
import { serviceSchema } from "@/lib/validations/services";
import { customerCreateSchema } from "@/lib/validations/customers";
import { businessHourSchema, businessHoursSchema, businessSettingsSchema } from "@/lib/validations/settings";

const validService = {
  name: "Corte",
  priceCents: 4500,
  durationMin: 30,
  professionalIds: [],
  consumption: [],
};

describe("validações de serviço", () => {
  it("aceita um serviço válido com defaults", () => {
    const parsed = serviceSchema.safeParse(validService);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.bufferBeforeMin).toBe(0);
      expect(parsed.data.bufferAfterMin).toBe(0);
      expect(parsed.data.isActive).toBe(true);
      expect(parsed.data.autoConsumeStock).toBe(false);
    }
  });

  it("rejeita preço negativo", () => {
    const parsed = serviceSchema.safeParse({ ...validService, priceCents: -1 });
    expect(parsed.success).toBe(false);
  });

  it("rejeita preço fracionário (deve ser centavos inteiros)", () => {
    const parsed = serviceSchema.safeParse({ ...validService, priceCents: 45.5 });
    expect(parsed.success).toBe(false);
  });

  it("rejeita duração zero ou negativa", () => {
    expect(serviceSchema.safeParse({ ...validService, durationMin: 0 }).success).toBe(false);
    expect(serviceSchema.safeParse({ ...validService, durationMin: -10 }).success).toBe(false);
  });

  it("rejeita duração acima de 8 horas", () => {
    expect(serviceSchema.safeParse({ ...validService, durationMin: 600 }).success).toBe(false);
  });

  it("rejeita buffer negativo", () => {
    expect(
      serviceSchema.safeParse({ ...validService, bufferBeforeMin: -5 }).success,
    ).toBe(false);
  });

  it("rejeita URL de imagem inválida", () => {
    expect(
      serviceSchema.safeParse({ ...validService, imageUrl: "nao-e-url" }).success,
    ).toBe(false);
  });

  it("aceita consumo com quantidade positiva", () => {
    const parsed = serviceSchema.safeParse({
      ...validService,
      autoConsumeStock: true,
      consumption: [
        { productId: "11111111-1111-4111-8111-111111111111", quantity: 0.5 },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it("rejeita consumo com quantidade zero", () => {
    const parsed = serviceSchema.safeParse({
      ...validService,
      consumption: [
        { productId: "11111111-1111-4111-8111-111111111111", quantity: 0 },
      ],
    });
    expect(parsed.success).toBe(false);
  });
});

describe("validações de cliente", () => {
  it("normaliza telefone para DDI + DDD", () => {
    const parsed = customerCreateSchema.safeParse({
      name: "João",
      phone: "(71) 99999-0000",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.phone).toBe("5571999990000");
    }
  });

  it("aceita cliente sem e-mail", () => {
    const parsed = customerCreateSchema.safeParse({
      name: "Maria",
      phone: "71988887777",
      email: "",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.email).toBeNull();
  });

  it("rejeita telefone curto", () => {
    expect(
      customerCreateSchema.safeParse({ name: "X", phone: "123" }).success,
    ).toBe(false);
  });
});

describe("validações de horário de funcionamento", () => {
  const openDay = {
    weekday: 1,
    isOpen: true,
    openTime: "09:00",
    closeTime: "19:00",
    breakStart: "12:00",
    breakEnd: "13:00",
  };

  it("aceita dia válido com pausa", () => {
    expect(businessHourSchema.safeParse(openDay).success).toBe(true);
  });

  it("rejeita fechamento antes da abertura", () => {
    const parsed = businessHourSchema.safeParse({ ...openDay, closeTime: "08:00" });
    expect(parsed.success).toBe(false);
  });

  it("rejeita pausa fora do expediente", () => {
    const parsed = businessHourSchema.safeParse({
      ...openDay,
      breakStart: "20:00",
      breakEnd: "21:00",
    });
    expect(parsed.success).toBe(false);
  });

  it("rejeita pausa invertida", () => {
    const parsed = businessHourSchema.safeParse({
      ...openDay,
      breakStart: "13:00",
      breakEnd: "12:00",
    });
    expect(parsed.success).toBe(false);
  });

  it("dia fechado dispensa validação de horários", () => {
    const parsed = businessHourSchema.safeParse({
      weekday: 0,
      isOpen: false,
      openTime: "00:00",
      closeTime: "00:00",
    });
    expect(parsed.success).toBe(true);
  });

  it("exige os sete dias", () => {
    const parsed = businessHoursSchema.safeParse({
      professionalId: null,
      hours: [openDay],
    });
    expect(parsed.success).toBe(false);
  });

  it("aceita os sete dias", () => {
    const hours = Array.from({ length: 7 }, (_, weekday) => ({
      ...openDay,
      weekday,
    }));
    const parsed = businessHoursSchema.safeParse({ professionalId: null, hours });
    expect(parsed.success).toBe(true);
  });
});

describe("validações de configuração", () => {
  const valid = {
    tradeName: "BarberMax",
    timezone: "America/Bahia",
    slotGranularityMin: 15,
    minLeadTimeMin: 60,
    maxAdvanceDays: 60,
    cancelMinHours: 4,
    rescheduleMinHours: 4,
    noShowFeeCents: 0,
  };

  it("aceita configuração válida", () => {
    expect(businessSettingsSchema.safeParse(valid).success).toBe(true);
  });

  it("rejeita granularidade fora da faixa", () => {
    expect(
      businessSettingsSchema.safeParse({ ...valid, slotGranularityMin: 2 }).success,
    ).toBe(false);
    expect(
      businessSettingsSchema.safeParse({ ...valid, slotGranularityMin: 120 }).success,
    ).toBe(false);
  });

  it("rejeita antecedência negativa", () => {
    expect(
      businessSettingsSchema.safeParse({ ...valid, minLeadTimeMin: -1 }).success,
    ).toBe(false);
  });

  it("rejeita UF diferente de duas letras", () => {
    expect(
      businessSettingsSchema.safeParse({ ...valid, addressState: "BAHIA" }).success,
    ).toBe(false);
  });
});
