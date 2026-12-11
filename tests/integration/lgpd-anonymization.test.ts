import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";

/**
 * Anonimização LGPD (art. 18).
 *
 * O que precisa ser verdade:
 *  1. dados pessoais são removidos/irreconhecíveis;
 *  2. a conta de acesso é desativada e as sessões revogadas;
 *  3. o histórico financeiro é PRESERVADO (valores, datas, vínculos);
 *  4. o registro não é apagado (auditoria e obrigação fiscal).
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

const CUSTOMER_ID = "ffffffff-0000-4000-8000-000000000001";
const USER_ID = "ffffffff-0000-4000-8000-000000000002";
const PROFESSIONAL_ID = "ffffffff-0000-4000-8000-000000000003";

async function cleanup() {
  await prisma.financialTransaction.deleteMany({ where: { createdById: USER_ID } });
  await prisma.appointment.deleteMany({ where: { customerId: CUSTOMER_ID } });
  await prisma.session.deleteMany({ where: { userId: USER_ID } });
  await prisma.customer.deleteMany({ where: { id: CUSTOMER_ID } });
  await prisma.user.deleteMany({ where: { id: USER_ID } });
  await prisma.professional.deleteMany({ where: { id: PROFESSIONAL_ID } });
}

beforeAll(async () => {
  await cleanup();

  await prisma.user.create({
    data: {
      id: USER_ID,
      email: `lgpd.${Date.now()}@teste.local`,
      passwordHash: "x",
      name: "Titular LGPD",
      status: "ACTIVE",
      customer: {
        create: {
          id: CUSTOMER_ID,
          name: "Titular LGPD",
          phone: `719${Date.now().toString().slice(-8)}`,
          email: "titular@teste.local",
          notes: "Preferência: máquina 2",
          lgpdConsentAt: new Date(),
        },
      },
    },
  });

  await prisma.session.create({
    data: {
      userId: USER_ID,
      tokenHash: `hash-${Date.now()}`,
      expiresAt: new Date(Date.now() + 86_400_000),
      idleExpiresAt: new Date(Date.now() + 86_400_000),
    },
  });

  await prisma.professional.create({
    data: { id: PROFESSIONAL_ID, displayName: "Prof LGPD" },
  });

  await prisma.appointment.create({
    data: {
      code: `LGPD${Date.now().toString().slice(-5)}`,
      customerId: CUSTOMER_ID,
      professionalId: PROFESSIONAL_ID,
      status: "COMPLETED",
      startsAt: new Date("2027-08-01T14:00:00.000Z"),
      endsAt: new Date("2027-08-01T14:30:00.000Z"),
      serviceDate: new Date("2027-08-01"),
      durationMin: 30,
      priceCents: 5000,
      completedAt: new Date("2027-08-01T14:30:00.000Z"),
      occupiedStart: new Date("2027-08-01T14:00:00.000Z"),
      occupiedEnd: new Date("2027-08-01T14:30:00.000Z"),
      items: {
        create: {
          nameSnapshot: "Corte",
          durationMin: 30,
          priceCents: 5000,
        },
      },
    },
  });

  await prisma.financialTransaction.create({
    data: {
      type: "INCOME",
      description: "Atendimento concluído",
      amountCents: 5000,
      status: "PAID",
      competenceDate: new Date("2027-08-01"),
      paidAt: new Date("2027-08-01T14:30:00.000Z"),
      createdById: USER_ID,
    },
  });
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

/** Replica a anonimização feita em customer-service. */
async function anonymize(customerId: string) {
  const anonymousName = `Cliente anonimizado ${customerId.slice(0, 8)}`;
  const anonymousPhone = `anon-${customerId.replace(/-/g, "").slice(0, 12)}`;

  const customer = await prisma.customer.findUniqueOrThrow({
    where: { id: customerId },
    select: { userId: true },
  });

  await prisma.$transaction(async (tx) => {
    await tx.customer.update({
      where: { id: customerId },
      data: {
        name: anonymousName,
        phone: anonymousPhone,
        email: null,
        birthDate: null,
        notes: null,
        anonymizedAt: new Date(),
      },
    });

    if (customer.userId) {
      await tx.user.update({
        where: { id: customer.userId },
        data: {
          name: anonymousName,
          phone: null,
          status: "INACTIVE",
          deletedAt: new Date(),
        },
      });
      await tx.session.updateMany({
        where: { userId: customer.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  });

  return anonymousName;
}

describe("anonimização LGPD", () => {
  it("remove dados pessoais do cliente", async () => {
    const anonymousName = await anonymize(CUSTOMER_ID);

    const customer = await prisma.customer.findUniqueOrThrow({
      where: { id: CUSTOMER_ID },
      select: { name: true, phone: true, email: true, notes: true, anonymizedAt: true },
    });

    expect(customer.name).toBe(anonymousName);
    expect(customer.name).not.toContain("Titular");
    expect(customer.phone.startsWith("anon-")).toBe(true);
    expect(customer.email).toBeNull();
    expect(customer.notes).toBeNull();
    expect(customer.anonymizedAt).not.toBeNull();
  });

  it("desativa a conta e revoga sessões", async () => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: USER_ID },
      select: { status: true, deletedAt: true, sessionVersion: true },
    });

    expect(user.status).toBe("INACTIVE");
    expect(user.deletedAt).not.toBeNull();

    const activeSessions = await prisma.session.count({
      where: { userId: USER_ID, revokedAt: null },
    });
    expect(activeSessions).toBe(0);
  });

  it("preserva o histórico de atendimento", async () => {
    const appointments = await prisma.appointment.findMany({
      where: { customerId: CUSTOMER_ID },
      select: { priceCents: true, status: true },
    });

    expect(appointments).toHaveLength(1);
    expect(appointments[0]?.priceCents).toBe(5000);
    expect(appointments[0]?.status).toBe("COMPLETED");
  });

  it("preserva o lançamento financeiro", async () => {
    const transactions = await prisma.financialTransaction.findMany({
      where: { createdById: USER_ID },
      select: { amountCents: true, status: true },
    });

    expect(transactions).toHaveLength(1);
    expect(transactions[0]?.amountCents).toBe(5000);
    expect(transactions[0]?.status).toBe("PAID");
  });

  it("não apaga o registro (mantém o id e o vínculo)", async () => {
    const customer = await prisma.customer.findUnique({
      where: { id: CUSTOMER_ID },
      select: { id: true },
    });
    expect(customer?.id).toBe(CUSTOMER_ID);
  });

  it("registro anonimizado sai da busca de clientes", async () => {
    const visible = await prisma.customer.findMany({
      where: { anonymizedAt: null, id: CUSTOMER_ID },
    });
    expect(visible).toHaveLength(0);
  });
});
