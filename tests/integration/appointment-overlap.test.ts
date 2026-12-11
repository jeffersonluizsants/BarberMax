import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";

/**
 * Teste de integridade da agenda contra um PostgreSQL real (barbermax_test).
 *
 * Objetivo: provar que a constraint `appointments_no_overlap` impede
 * overbooking MESMO quando duas transaÃ§Ãµes concorrentes tentam o mesmo slot.
 * Esta Ã© a garantia que nÃ£o pode depender de cÃ³digo JavaScript.
 */

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:5432/barbermax_test?schema=public";

const adapter = new PrismaPg({
  connectionString: TEST_DATABASE_URL,
  max: 10,
});
const prisma = new PrismaClient({ adapter });

// IDs fixos para facilitar limpeza.
const CUSTOMER_ID = "aaaaaaaa-0000-4000-8000-000000000001";
const PROFESSIONAL_ID = "aaaaaaaa-0000-4000-8000-000000000002";
const USER_ID = "aaaaaaaa-0000-4000-8000-000000000003";

beforeAll(async () => {
  // Limpa resÃ­duos de execuÃ§Ãµes anteriores.
  await prisma.appointment.deleteMany({
    where: { professionalId: PROFESSIONAL_ID },
  });
  await prisma.customer.deleteMany({ where: { id: CUSTOMER_ID } });
  await prisma.professional.deleteMany({ where: { id: PROFESSIONAL_ID } });
  await prisma.user.deleteMany({ where: { id: USER_ID } });

  await prisma.user.create({
    data: {
      id: USER_ID,
      email: `overlap.${Date.now()}@teste.local`,
      passwordHash: "x",
      name: "Teste Overlap",
    },
  });

  await prisma.customer.create({
    data: {
      id: CUSTOMER_ID,
      name: "Cliente Overlap",
      phone: `719${Date.now().toString().slice(-8)}`,
    },
  });

  await prisma.professional.create({
    data: { id: PROFESSIONAL_ID, displayName: "Profissional Overlap" },
  });
});

afterAll(async () => {
  await prisma.appointment.deleteMany({
    where: { professionalId: PROFESSIONAL_ID },
  });
  await prisma.customer.deleteMany({ where: { id: CUSTOMER_ID } });
  await prisma.professional.deleteMany({ where: { id: PROFESSIONAL_ID } });
  await prisma.user.deleteMany({ where: { id: USER_ID } });
  await prisma.$disconnect();
});

function appointmentData(code: string, startIso: string, endIso: string) {
  return {
    code,
    customerId: CUSTOMER_ID,
    professionalId: PROFESSIONAL_ID,
    status: "CONFIRMED" as const,
    startsAt: new Date(startIso),
    endsAt: new Date(endIso),
    serviceDate: new Date(`2026-12-15`),
    durationMin: 30,
    priceCents: 5000,
    occupiedStart: new Date(startIso),
    occupiedEnd: new Date(endIso),
  };
}

describe("constraint anti-overbooking (EXCLUDE USING gist)", () => {
  it("aceita agendamento isolado", async () => {
    const created = await prisma.appointment.create({
      data: appointmentData(
        "OK0001",
        "2026-12-15T17:00:00.000Z",
        "2026-12-15T17:30:00.000Z",
      ),
    });
    expect(created.id).toBeTruthy();
  });

  it("REJEITA agendamento sobreposto no mesmo profissional", async () => {
    // 14:00 local = 17:00 UTC. SobreposiÃ§Ã£o de 15 min.
    await expect(
      prisma.appointment.create({
        data: appointmentData(
          "OVERLP",
          "2026-12-15T17:15:00.000Z",
          "2026-12-15T17:45:00.000Z",
        ),
      }),
    ).rejects.toThrow(/no_overlap|exclusion/i);
  });

  it("PERMITE horÃ¡rio adjacente (fim == inÃ­cio, range semiaberto)", async () => {
    const adjacent = await prisma.appointment.create({
      data: appointmentData(
        "ADJ001",
        "2026-12-15T17:30:00.000Z",
        "2026-12-15T18:00:00.000Z",
      ),
    });
    expect(adjacent.id).toBeTruthy();
  });

  it("PERMITE mesmo horÃ¡rio para profissional DIFERENTE", async () => {
    const otherProfessional = await prisma.professional.create({
      data: { displayName: "Outro Profissional" },
    });

    try {
      const created = await prisma.appointment.create({
        data: {
          ...appointmentData(
            "OUTRP1",
            "2026-12-15T17:00:00.000Z",
            "2026-12-15T17:30:00.000Z",
          ),
          professionalId: otherProfessional.id,
        },
      });
      expect(created.id).toBeTruthy();
    } finally {
      await prisma.appointment.deleteMany({
        where: { professionalId: otherProfessional.id },
      });
      await prisma.professional.delete({ where: { id: otherProfessional.id } });
    }
  });

  it("PERMITE sobrepor um agendamento CANCELADO", async () => {
    const canceledStart = "2026-12-15T19:00:00.000Z";
    const canceledEnd = "2026-12-15T19:30:00.000Z";

    await prisma.appointment.create({
      data: {
        ...appointmentData("CANC01", canceledStart, canceledEnd),
        status: "CANCELED",
      },
    });

    const replacement = await prisma.appointment.create({
      data: appointmentData(
        "NEW001",
        "2026-12-15T19:10:00.000Z",
        "2026-12-15T19:40:00.000Z",
      ),
    });
    expect(replacement.id).toBeTruthy();
  });

  it("BLOQUEIA overbooking sob concorrÃªncia real (10 tentativas simultÃ¢neas)", async () => {
    const start = "2026-12-16T13:00:00.000Z";
    const end = "2026-12-16T13:30:00.000Z";

    // Dispara 10 criaÃ§Ãµes simultÃ¢neas para o MESMO slot.
    const attempts = Array.from({ length: 10 }, (_, index) =>
      prisma.appointment
        .create({
          data: appointmentData(
            `CONC${String(index).padStart(2, "0")}`,
            start,
            end,
          ),
        })
        .then(() => "ok" as const)
        .catch(() => "conflict" as const),
    );

    const outcomes = await Promise.all(attempts);
    const successes = outcomes.filter((o) => o === "ok").length;
    const conflicts = outcomes.filter((o) => o === "conflict").length;

    // Exatamente UMA deve vencer; as outras nove, recusadas.
    expect(successes).toBe(1);
    expect(conflicts).toBe(9);

    const stored = await prisma.appointment.count({
      where: {
        professionalId: PROFESSIONAL_ID,
        startsAt: new Date(start),
      },
    });
    expect(stored).toBe(1);
  });
});

describe("constraints de integridade monetÃ¡ria", () => {
  it("rejeita preÃ§o negativo", async () => {
    await expect(
      prisma.appointment.create({
        data: {
          ...appointmentData(
            "NEG001",
            "2026-12-17T10:00:00.000Z",
            "2026-12-17T10:30:00.000Z",
          ),
          priceCents: -100,
        },
      }),
    ).rejects.toThrow();
  });

  it("rejeita fim anterior ao inÃ­cio", async () => {
    await expect(
      prisma.appointment.create({
        data: appointmentData(
          "INV001",
          "2026-12-17T10:00:00.000Z",
          "2026-12-17T09:30:00.000Z",
        ),
      }),
    ).rejects.toThrow();
  });

  it("rejeita duraÃ§Ã£o zero", async () => {
    await expect(
      prisma.appointment.create({
        data: {
          ...appointmentData(
            "ZER001",
            "2026-12-17T12:00:00.000Z",
            "2026-12-17T12:30:00.000Z",
          ),
          durationMin: 0,
        },
      }),
    ).rejects.toThrow();
  });
});

