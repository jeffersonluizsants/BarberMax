import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";

/**
 * Regras de exclusão de serviço e preservação do histórico.
 *
 * Cenários cobertos:
 *  1. Serviço nunca usado → soft delete real (deletedAt preenchido).
 *  2. Serviço já usado → apenas desativado (histórico intacto).
 *  3. Serviço com agendamento futuro ativo → exclusão BLOQUEADA.
 *
 * A regra é de domínio (service-management), então o teste replica a decisão
 * no banco para garantir que as consultas usadas estão corretas.
 */

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:5432/barbermax_test?schema=public";

const adapter = new PrismaPg({
  connectionString: TEST_DATABASE_URL,
  options: "-c timezone=UTC",
  max: 4,
});
const prisma = new PrismaClient({ adapter });

const CUSTOMER_ID = "cccccccc-0000-4000-8000-000000000001";
const PROFESSIONAL_ID = "cccccccc-0000-4000-8000-000000000002";
const UNUSED_SERVICE = "cccccccc-0000-4000-8000-000000000003";
const USED_SERVICE = "cccccccc-0000-4000-8000-000000000004";
const FUTURE_SERVICE = "cccccccc-0000-4000-8000-000000000005";

async function cleanup() {
  await prisma.appointment.deleteMany({
    where: { professionalId: PROFESSIONAL_ID },
  });
  await prisma.serviceProductConsumption.deleteMany({
    where: { serviceId: { in: [UNUSED_SERVICE, USED_SERVICE, FUTURE_SERVICE] } },
  });
  await prisma.service.deleteMany({
    where: { id: { in: [UNUSED_SERVICE, USED_SERVICE, FUTURE_SERVICE] } },
  });
  await prisma.customer.deleteMany({ where: { id: CUSTOMER_ID } });
  await prisma.professional.deleteMany({ where: { id: PROFESSIONAL_ID } });
}

beforeAll(async () => {
  await cleanup();

  await prisma.customer.create({
    data: {
      id: CUSTOMER_ID,
      name: "Cliente Serviço",
      phone: `719${Date.now().toString().slice(-8)}`,
    },
  });

  await prisma.professional.create({
    data: { id: PROFESSIONAL_ID, displayName: "Prof Serviço" },
  });

  await prisma.service.createMany({
    data: [
      { id: UNUSED_SERVICE, name: "Serviço nunca usado", priceCents: 1000, durationMin: 30 },
      { id: USED_SERVICE, name: "Serviço com histórico", priceCents: 2000, durationMin: 30 },
      { id: FUTURE_SERVICE, name: "Serviço com futuro", priceCents: 3000, durationMin: 30 },
    ],
  });
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

/** Replica a consulta de agendamentos futuros usada pelo serviço. */
async function countFutureActive(serviceId: string): Promise<number> {
  return prisma.appointment.count({
    where: {
      status: { in: ["PENDING", "CONFIRMED", "IN_PROGRESS"] },
      startsAt: { gte: new Date() },
      items: { some: { serviceId } },
    },
  });
}

describe("exclusão de serviço", () => {
  it("serviço nunca usado não tem agendamentos futuros", async () => {
    expect(await countFutureActive(UNUSED_SERVICE)).toBe(0);
  });

  it("agendamento futuro conta como bloqueio de exclusão", async () => {
    await prisma.appointment.create({
      data: {
        code: `FUT${Date.now().toString().slice(-6)}`,
        customerId: CUSTOMER_ID,
        professionalId: PROFESSIONAL_ID,
        status: "CONFIRMED",
        startsAt: new Date("2027-06-01T14:00:00.000Z"),
        endsAt: new Date("2027-06-01T14:30:00.000Z"),
        serviceDate: new Date("2027-06-01"),
        durationMin: 30,
        priceCents: 3000,
        occupiedStart: new Date("2027-06-01T14:00:00.000Z"),
        occupiedEnd: new Date("2027-06-01T14:30:00.000Z"),
        items: {
          create: {
            serviceId: FUTURE_SERVICE,
            nameSnapshot: "Serviço com futuro",
            durationMin: 30,
            priceCents: 3000,
          },
        },
      },
    });

    expect(await countFutureActive(FUTURE_SERVICE)).toBe(1);
  });

  it("agendamento passado NÃO bloqueia exclusão", async () => {
    await prisma.appointment.create({
      data: {
        code: `PST${Date.now().toString().slice(-6)}`,
        customerId: CUSTOMER_ID,
        professionalId: PROFESSIONAL_ID,
        status: "COMPLETED",
        startsAt: new Date("2020-01-10T14:00:00.000Z"),
        endsAt: new Date("2020-01-10T14:30:00.000Z"),
        serviceDate: new Date("2020-01-10"),
        durationMin: 30,
        priceCents: 2000,
        occupiedStart: new Date("2020-01-10T14:00:00.000Z"),
        occupiedEnd: new Date("2020-01-10T14:30:00.000Z"),
        items: {
          create: {
            serviceId: USED_SERVICE,
            nameSnapshot: "Serviço com histórico",
            durationMin: 30,
            priceCents: 2000,
          },
        },
      },
    });

    expect(await countFutureActive(USED_SERVICE)).toBe(0);
  });

  it("histórico do serviço desativado permanece consultável", async () => {
    // Simula a desativação (regra aplicada quando já há histórico).
    await prisma.service.update({
      where: { id: USED_SERVICE },
      data: { isActive: false },
    });

    const item = await prisma.appointmentItem.findFirst({
      where: { serviceId: USED_SERVICE },
      select: { nameSnapshot: true, priceCents: true },
    });

    expect(item?.nameSnapshot).toBe("Serviço com histórico");
    expect(item?.priceCents).toBe(2000);

    // O catálogo público deixa de vê-lo; o histórico continua.
    const publicList = await prisma.service.findMany({
      where: { isActive: true, deletedAt: null, id: USED_SERVICE },
    });
    expect(publicList).toHaveLength(0);
  });

  it("snapshot preserva o preço mesmo após alterar o catálogo", async () => {
    await prisma.service.update({
      where: { id: USED_SERVICE },
      data: { priceCents: 9999 },
    });

    const item = await prisma.appointmentItem.findFirst({
      where: { serviceId: USED_SERVICE },
      select: { priceCents: true },
    });

    // O item histórico permanece com o valor originalmente contratado.
    expect(item?.priceCents).toBe(2000);
  });

  it("soft delete preenche deletedAt e some do catálogo público", async () => {
    await prisma.service.update({
      where: { id: UNUSED_SERVICE },
      data: { isActive: false, deletedAt: new Date() },
    });

    const visible = await prisma.service.findMany({
      where: { isActive: true, deletedAt: null, id: UNUSED_SERVICE },
    });
    expect(visible).toHaveLength(0);

    const stillInDatabase = await prisma.service.findUnique({
      where: { id: UNUSED_SERVICE },
      select: { deletedAt: true },
    });
    expect(stillInDatabase?.deletedAt).not.toBeNull();
  });
});
