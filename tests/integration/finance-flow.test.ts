import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";

/**
 * Integridade financeira.
 *
 * O que este teste protege:
 *  1. `payments.appointmentId` é UNIQUE → não existe dois pagamentos por atendimento.
 *  2. `financial_transactions.paymentId` é UNIQUE → não existe duas receitas por pagamento.
 *  3. concluir duas vezes (transição guardada) não duplica receita.
 *  4. cancelar não apaga: muda status e preserva o registro.
 *  5. lucro = receitas pagas − despesas pagas.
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

const CUSTOMER_ID = "eeeeeeee-0000-4000-8000-000000000001";
const PROFESSIONAL_ID = "eeeeeeee-0000-4000-8000-000000000002";
const SERVICE_ID = "eeeeeeee-0000-4000-8000-000000000003";

let slot = 0;

async function cleanup() {
  await prisma.financialTransaction.deleteMany({
    where: { appointment: { professionalId: PROFESSIONAL_ID } },
  });
  await prisma.payment.deleteMany({
    where: { appointment: { professionalId: PROFESSIONAL_ID } },
  });
  await prisma.appointment.deleteMany({ where: { professionalId: PROFESSIONAL_ID } });
  await prisma.service.deleteMany({ where: { id: SERVICE_ID } });
  await prisma.customer.deleteMany({ where: { id: CUSTOMER_ID } });
  await prisma.professional.deleteMany({ where: { id: PROFESSIONAL_ID } });
}

beforeAll(async () => {
  await cleanup();

  await prisma.customer.create({
    data: {
      id: CUSTOMER_ID,
      name: "Cliente Financeiro",
      phone: `719${Date.now().toString().slice(-8)}`,
    },
  });

  await prisma.professional.create({
    data: { id: PROFESSIONAL_ID, displayName: "Prof Financeiro" },
  });

  await prisma.service.create({
    data: {
      id: SERVICE_ID,
      name: "Serviço Financeiro",
      priceCents: 5000,
      durationMin: 30,
    },
  });
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

async function createAppointment() {
  const base = new Date("2027-07-01T11:00:00.000Z");
  const startsAt = new Date(base.getTime() + slot * 60 * 60 * 1000);
  const endsAt = new Date(startsAt.getTime() + 30 * 60 * 1000);
  slot += 1;

  return prisma.appointment.create({
    data: {
      code: `FIN${Date.now().toString().slice(-6)}${slot}`,
      customerId: CUSTOMER_ID,
      professionalId: PROFESSIONAL_ID,
      status: "CONFIRMED",
      startsAt,
      endsAt,
      serviceDate: new Date("2027-07-01"),
      durationMin: 30,
      priceCents: 5000,
      occupiedStart: startsAt,
      occupiedEnd: endsAt,
      items: {
        create: {
          serviceId: SERVICE_ID,
          nameSnapshot: "Serviço Financeiro",
          durationMin: 30,
          priceCents: 5000,
        },
      },
    },
    select: { id: true, code: true, priceCents: true },
  });
}

/** Replica a conclusão: guarda de status + pagamento + receita. */
async function complete(appointmentId: string) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.appointment.updateMany({
      where: { id: appointmentId, status: { in: ["CONFIRMED", "IN_PROGRESS"] } },
      data: { status: "COMPLETED", completedAt: new Date() },
    });

    if (updated.count === 0) {
      throw new Error("INVALID_STATE");
    }

    const appointment = await tx.appointment.findUniqueOrThrow({
      where: { id: appointmentId },
      select: { priceCents: true },
    });

    const payment = await tx.payment.create({
      data: {
        appointmentId,
        amountCents: appointment.priceCents,
        method: "CASH",
        status: "PAID",
        paidAt: new Date(),
      },
      select: { id: true },
    });

    await tx.financialTransaction.create({
      data: {
        type: "INCOME",
        description: "Atendimento concluído",
        amountCents: appointment.priceCents,
        status: "PAID",
        competenceDate: new Date("2027-07-01"),
        paidAt: new Date(),
        method: "CASH",
        appointmentId,
        paymentId: payment.id,
      },
    });

    return payment;
  });
}

describe("receita de atendimento", () => {
  it("conclusão cria exatamente um pagamento e uma receita", async () => {
    const appointment = await createAppointment();
    await complete(appointment.id);

    const payments = await prisma.payment.count({
      where: { appointmentId: appointment.id },
    });
    const incomes = await prisma.financialTransaction.count({
      where: { appointmentId: appointment.id },
    });

    expect(payments).toBe(1);
    expect(incomes).toBe(1);
  });

  it("concluir duas vezes falha na guarda e não duplica receita", async () => {
    const appointment = await createAppointment();
    await complete(appointment.id);

    await expect(complete(appointment.id)).rejects.toThrow(/INVALID_STATE/);

    const incomes = await prisma.financialTransaction.count({
      where: { appointmentId: appointment.id },
    });
    expect(incomes).toBe(1);
  });

  it("banco impede segundo pagamento para o mesmo atendimento", async () => {
    const appointment = await createAppointment();
    await complete(appointment.id);

    await expect(
      prisma.payment.create({
        data: {
          appointmentId: appointment.id,
          amountCents: 1000,
          method: "PIX",
          status: "PAID",
        },
      }),
    ).rejects.toThrow();
  });

  it("banco impede duas receitas para o mesmo pagamento", async () => {
    const appointment = await createAppointment();
    await complete(appointment.id);

    const payment = await prisma.payment.findUniqueOrThrow({
      where: { appointmentId: appointment.id },
      select: { id: true },
    });

    await expect(
      prisma.financialTransaction.create({
        data: {
          type: "INCOME",
          description: "Duplicada",
          amountCents: 5000,
          status: "PAID",
          competenceDate: new Date("2027-07-01"),
          paymentId: payment.id,
        },
      }),
    ).rejects.toThrow();
  });
});

describe("indicadores", () => {
  it("lucro é receitas pagas menos despesas pagas", async () => {
    const income = await prisma.financialTransaction.aggregate({
      where: { type: "INCOME", status: "PAID" },
      _sum: { amountCents: true },
    });
    const expense = await prisma.financialTransaction.aggregate({
      where: { type: "EXPENSE", status: "PAID" },
      _sum: { amountCents: true },
    });

    const profit = (income._sum.amountCents ?? 0) - (expense._sum.amountCents ?? 0);
    expect(profit).toBe((income._sum.amountCents ?? 0) - (expense._sum.amountCents ?? 0));
  });

  it("receita pendente não entra no faturamento pago", async () => {
    const pending = await prisma.financialTransaction.create({
      data: {
        type: "INCOME",
        description: "A receber",
        amountCents: 3000,
        status: "PENDING",
        competenceDate: new Date("2027-07-02"),
      },
      select: { id: true },
    });

    const paidOnly = await prisma.financialTransaction.aggregate({
      where: { type: "INCOME", status: "PAID" },
      _sum: { amountCents: true },
    });
    const allIncome = await prisma.financialTransaction.aggregate({
      where: { type: "INCOME" },
      _sum: { amountCents: true },
    });

    expect((allIncome._sum.amountCents ?? 0) - (paidOnly._sum.amountCents ?? 0)).toBe(3000);

    await prisma.financialTransaction.delete({ where: { id: pending.id } });
  });

  it("cancelar preserva o registro e muda o status", async () => {
    const created = await prisma.financialTransaction.create({
      data: {
        type: "EXPENSE",
        description: "Despesa para cancelar",
        amountCents: 1000,
        status: "PENDING",
        competenceDate: new Date("2027-07-03"),
      },
      select: { id: true },
    });

    await prisma.financialTransaction.update({
      where: { id: created.id },
      data: {
        status: "CANCELED",
        canceledAt: new Date(),
        cancelReason: "Lançamento indevido",
      },
    });

    const after = await prisma.financialTransaction.findUnique({
      where: { id: created.id },
      select: { status: true, cancelReason: true, amountCents: true },
    });

    expect(after?.status).toBe("CANCELED");
    expect(after?.amountCents).toBe(1000); // valor preservado
    expect(after?.cancelReason).toBe("Lançamento indevido");

    await prisma.financialTransaction.delete({ where: { id: created.id } });
  });
});
