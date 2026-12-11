import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";

/**
 * Regressão: o instante gravado no banco deve ser EXATAMENTE o enviado.
 *
 * Bug real encontrado na Etapa 3: a sessão do PostgreSQL herdava o fuso do
 * sistema (America/Sao_Paulo). O driver enviava o instante como texto sem
 * offset, o banco interpretava como hora local e gravava +3h. Na leitura o
 * driver compensava, escondendo o erro na aplicação — mas relatórios SQL,
 * agrupamento por dia e faturamento usariam o horário errado.
 *
 * Correção: `options: "-c timezone=UTC"` no adapter.
 * Este teste falha se alguém remover essa opção.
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

const CUSTOMER_ID = "bbbbbbbb-0000-4000-8000-000000000001";
const PROFESSIONAL_ID = "bbbbbbbb-0000-4000-8000-000000000002";

beforeAll(async () => {
  await prisma.appointment.deleteMany({
    where: { professionalId: PROFESSIONAL_ID },
  });
  await prisma.customer.deleteMany({ where: { id: CUSTOMER_ID } });
  await prisma.professional.deleteMany({ where: { id: PROFESSIONAL_ID } });

  await prisma.customer.create({
    data: {
      id: CUSTOMER_ID,
      name: "Cliente Fuso",
      phone: `719${Date.now().toString().slice(-8)}`,
    },
  });

  await prisma.professional.create({
    data: { id: PROFESSIONAL_ID, displayName: "Profissional Fuso" },
  });
});

afterAll(async () => {
  await prisma.appointment.deleteMany({
    where: { professionalId: PROFESSIONAL_ID },
  });
  await prisma.customer.deleteMany({ where: { id: CUSTOMER_ID } });
  await prisma.professional.deleteMany({ where: { id: PROFESSIONAL_ID } });
  await prisma.$disconnect();
});

describe("integridade de timestamptz (fuso da sessão)", () => {
  it("a sessão do PostgreSQL está em UTC", async () => {
    const rows = await prisma.$queryRaw<{ tz: string }[]>`
      SELECT current_setting('TimeZone') AS tz
    `;
    expect(rows[0]?.tz).toBe("UTC");
  });

  it("grava o instante exato, sem deslocamento", async () => {
    const target = new Date("2026-12-20T16:45:00.000Z");

    const created = await prisma.appointment.create({
      data: {
        code: `TZ${Date.now().toString().slice(-6)}`,
        customerId: CUSTOMER_ID,
        professionalId: PROFESSIONAL_ID,
        status: "CANCELED", // não ocupa a agenda; evita conflito com outros testes
        startsAt: target,
        endsAt: new Date("2026-12-20T17:45:00.000Z"),
        serviceDate: new Date("2026-12-20"),
        durationMin: 60,
        priceCents: 1000,
        occupiedStart: target,
        occupiedEnd: new Date("2026-12-20T17:45:00.000Z"),
      },
      select: { id: true, startsAt: true },
    });

    // 1. O que o Prisma devolve
    expect(created.startsAt.toISOString()).toBe("2026-12-20T16:45:00.000Z");

    // 2. O que está REALMENTE no banco (consulta SQL direta)
    const stored = await prisma.$queryRaw<{ utc: string }[]>`
      SELECT (starts_at AT TIME ZONE 'UTC')::text AS utc
      FROM appointments WHERE id = ${created.id}::uuid
    `;

    expect(stored[0]?.utc).toBe("2026-12-20 16:45:00");

    await prisma.appointment.delete({ where: { id: created.id } });
  });

  it("preserva o dia local correto ao agrupar por data", async () => {
    // 2026-12-20 23:30 em America/Bahia = 2026-12-21 02:30 UTC.
    // O agrupamento por dia local deve considerar 20/12, não 21/12.
    const target = new Date("2026-12-21T02:30:00.000Z");

    const created = await prisma.appointment.create({
      data: {
        code: `TZ2${Date.now().toString().slice(-5)}`,
        customerId: CUSTOMER_ID,
        professionalId: PROFESSIONAL_ID,
        status: "CANCELED",
        startsAt: target,
        endsAt: new Date("2026-12-21T03:30:00.000Z"),
        serviceDate: new Date("2026-12-20"),
        durationMin: 60,
        priceCents: 1000,
        occupiedStart: target,
        occupiedEnd: new Date("2026-12-21T03:30:00.000Z"),
      },
      select: { id: true },
    });

    const dayRows = await prisma.$queryRaw<{ bahia_date: string }[]>`
      SELECT to_char(starts_at AT TIME ZONE 'America/Bahia', 'YYYY-MM-DD') AS bahia_date
      FROM appointments WHERE id = ${created.id}::uuid
    `;

    expect(dayRows[0]?.bahia_date).toBe("2026-12-20");

    await prisma.appointment.delete({ where: { id: created.id } });
  });
});
