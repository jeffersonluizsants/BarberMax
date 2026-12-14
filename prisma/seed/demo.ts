/**
 * Seed de DEMONSTRAÇÃO — apenas desenvolvimento.
 *
 * Bloqueado em produção por dupla proteção:
 *  1. `seedDemo()` lança se NODE_ENV=production
 *  2. o runner (`run.ts`) nem importa este arquivo em produção
 *
 * Nunca contém dados de pessoas reais.
 */

import { prisma } from "@/server/db/client";
import { hashPassword } from "@/server/auth/password";

export async function seedDemo(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Seed de demonstração bloqueado em produção. Nenhum dado foi alterado.",
    );
  }

  console.info("[seed:demo] Criando dados de demonstração…");

  const clientRole = await prisma.role.findUniqueOrThrow({
    where: { code: "CLIENT" },
    select: { id: true },
  });

  const professionalRole = await prisma.role.findUniqueOrThrow({
    where: { code: "PROFESSIONAL" },
    select: { id: true },
  });

  const passwordHash = await hashPassword("Demo1234");

  // Cliente de demonstração
  await prisma.user.upsert({
    where: { email: "cliente@demo.local" },
    update: {},
    create: {
      email: "cliente@demo.local",
      name: "Cliente Demonstração",
      phone: "5571999990001",
      passwordHash,
      status: "ACTIVE",
      roles: { create: { roleId: clientRole.id } },
      customer: {
        create: {
          name: "Cliente Demonstração",
          phone: "5571999990001",
          email: "cliente@demo.local",
          lgpdConsentAt: new Date(),
        },
      },
    },
  });

  console.info("[seed:demo] Cliente: cliente@demo.local / Demo1234");

  // Profissional de demonstração
  const professionalUser = await prisma.user.findUnique({
    where: { email: "profissional@demo.local" },
    select: { id: true },
  });

  if (!professionalUser) {
    await prisma.user.create({
      data: {
        email: "profissional@demo.local",
        name: "Profissional Demonstração",
        phone: "5571999990002",
        passwordHash,
        status: "ACTIVE",
        roles: { create: { roleId: professionalRole.id } },
        professional: {
          create: {
            displayName: "Profissional Demonstração",
            isActive: true,
          },
        },
      },
    });
  } else {
    // Garante que o perfil profissional exista.
    await prisma.professional.upsert({
      where: { userId: professionalUser.id },
      update: {},
      create: { userId: professionalUser.id, displayName: "Profissional Demonstração" },
    });
  }

  console.info("[seed:demo] Profissional: profissional@demo.local / Demo1234");

  // Serviços de demonstração
  const category = await prisma.serviceCategory.findUnique({
    where: { name: "Combos" },
    select: { id: true },
  });

  const professional = await prisma.professional.findFirst({
    where: { user: { email: "profissional@demo.local" } },
    select: { id: true },
  });

  const demoServices = [
    { name: "Corte Masculino", priceCents: 4500, durationMin: 30 },
    { name: "Corte Degradê", priceCents: 5500, durationMin: 40 },
    { name: "Barba", priceCents: 3500, durationMin: 30 },
    { name: "Corte + Barba", priceCents: 7500, durationMin: 60 },
    { name: "Sobrancelha", priceCents: 2000, durationMin: 15 },
    { name: "Pigmentação", priceCents: 6000, durationMin: 45 },
  ];

  for (const service of demoServices) {
    const existing = await prisma.service.findFirst({
      where: { name: service.name },
      select: { id: true },
    });

    if (existing) continue;

    const created = await prisma.service.create({
      data: {
        name: service.name,
        description: `Serviço de demonstração: ${service.name}.`,
        categoryId: category?.id ?? null,
        priceCents: service.priceCents,
        durationMin: service.durationMin,
        isActive: true,
      },
      select: { id: true },
    });

    if (professional) {
      await prisma.professionalService.create({
        data: { professionalId: professional.id, serviceId: created.id },
      });
    }
  }

  console.info(`[seed:demo] ${demoServices.length} serviços de demonstração garantidos.`);

  // ── Produtos de demonstração ──────────────────────────────────────────────
  const demoProducts = [
    { sku: "DEMO-LAM", name: "Lâmina descartável", category: "Descartáveis", unit: "UN" as const, quantity: 50, min: 10, cost: 120, sale: null },
    { sku: "DEMO-POM", name: "Pomada modeladora", category: "Finalizadores", unit: "G" as const, quantity: 500, min: 100, cost: 8, sale: 4500 },
    { sku: "DEMO-SHA", name: "Shampoo profissional", category: "Higiene", unit: "ML" as const, quantity: 1000, min: 200, cost: 6, sale: 3800 },
    { sku: "DEMO-GEL", name: "Gel fixador", category: "Finalizadores", unit: "ML" as const, quantity: 300, min: 80, cost: 4, sale: 2500 },
    { sku: "DEMO-ALG", name: "Algodão", category: "Consumíveis", unit: "G" as const, quantity: 400, min: 100, cost: 2, sale: null },
  ];

  const productIds: Record<string, string> = {};

  for (const product of demoProducts) {
    const existing = await prisma.product.findUnique({
      where: { sku: product.sku },
      select: { id: true },
    });

    if (existing) {
      productIds[product.sku] = existing.id;
      continue;
    }

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.product.create({
        data: {
          sku: product.sku,
          name: product.name,
          category: product.category,
          unit: product.unit,
          currentStock: 0,
          minStock: product.min,
          costCents: product.cost,
          salePriceCents: product.sale,
          isActive: true,
          trackStock: true,
          isVisibleInStore: product.sale !== null,
          storeDescription:
            product.sale !== null
              ? `${product.name} para uso profissional e em casa.`
              : null,
        },
        select: { id: true },
      });

      // Saldo inicial entra como movimentação rastreável.
      await tx.stockMovement.create({
        data: {
          productId: row.id,
          type: "PURCHASE_IN",
          quantityDelta: product.quantity,
          unitCostCents: product.cost,
          reason: "Estoque inicial de demonstração",
        },
      });

      await tx.product.update({
        where: { id: row.id },
        data: { currentStock: product.quantity },
      });

      return row;
    });

    productIds[product.sku] = created.id;
  }

  console.info(`[seed:demo] ${demoProducts.length} produtos de demonstração garantidos.`);

  // ── Consumo de estoque por serviço ────────────────────────────────────────
  const barba = await prisma.service.findFirst({
    where: { name: "Barba" },
    select: { id: true },
  });

  const corte = await prisma.service.findFirst({
    where: { name: "Corte Masculino" },
    select: { id: true },
  });

  if (barba && productIds["DEMO-LAM"]) {
    await prisma.service.update({
      where: { id: barba.id },
      data: {
        autoConsumeStock: true,
        consumption: {
          connectOrCreate: {
            where: {
              serviceId_productId: {
                serviceId: barba.id,
                productId: productIds["DEMO-LAM"],
              },
            },
            create: { productId: productIds["DEMO-LAM"], quantity: 1 },
          },
        },
      },
    });
  }

  if (corte && productIds["DEMO-POM"]) {
    await prisma.service.update({
      where: { id: corte.id },
      data: {
        autoConsumeStock: true,
        consumption: {
          connectOrCreate: {
            where: {
              serviceId_productId: {
                serviceId: corte.id,
                productId: productIds["DEMO-POM"],
              },
            },
            create: { productId: productIds["DEMO-POM"], quantity: 5 },
          },
        },
      },
    });
  }

  console.info("[seed:demo] Consumo de estoque configurado (Barba → lâmina, Corte → pomada).");

  // ── Movimento financeiro de demonstração ──────────────────────────────────
  const incomeCategory = await prisma.financialCategory.findFirst({
    where: { name: "Serviços", type: "INCOME" },
    select: { id: true },
  });

  const demoCustomer = await prisma.customer.findFirst({
    where: { name: "Cliente Demonstração" },
    select: { id: true },
  });

  const demoProfessional = await prisma.professional.findFirst({
    select: { id: true },
  });

  const corteService = await prisma.service.findFirst({
    where: { name: "Corte + Barba" },
    select: { id: true, name: true, priceCents: true, durationMin: true },
  });

  if (demoCustomer && demoProfessional && corteService && incomeCategory) {
    // Dois atendimentos concluídos ontem, em horários distintos (evita a
    // constraint anti-overbooking).
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const baseSlots = [
      { hour: 10, code: "DEMOF001" },
      { hour: 15, code: "DEMOF002" },
    ];

    for (const slot of baseSlots) {
      const existing = await prisma.appointment.findUnique({
        where: { code: slot.code },
        select: { id: true },
      });
      if (existing) continue;

      const startsAt = new Date(yesterday);
      startsAt.setHours(slot.hour + 3, 0, 0, 0); // 3h de offset (Bahia)
      const endsAt = new Date(
        startsAt.getTime() + corteService.durationMin * 60 * 1000,
      );

      await prisma.$transaction(async (tx) => {
        const appointment = await tx.appointment.create({
          data: {
            code: slot.code,
            customerId: demoCustomer.id,
            professionalId: demoProfessional.id,
            status: "COMPLETED",
            startsAt,
            endsAt,
            serviceDate: new Date(
              startsAt.toISOString().slice(0, 10) + "T00:00:00.000Z",
            ),
            durationMin: corteService.durationMin,
            priceCents: corteService.priceCents,
            occupiedStart: startsAt,
            occupiedEnd: endsAt,
            completedAt: endsAt,
            items: {
              create: {
                serviceId: corteService.id,
                nameSnapshot: corteService.name,
                durationMin: corteService.durationMin,
                priceCents: corteService.priceCents,
              },
            },
          },
          select: { id: true },
        });

        const payment = await tx.payment.create({
          data: {
            appointmentId: appointment.id,
            amountCents: corteService.priceCents,
            method: slot.hour === 10 ? "PIX" : "CREDIT",
            status: "PAID",
            paidAt: endsAt,
          },
          select: { id: true },
        });

        await tx.financialTransaction.create({
          data: {
            type: "INCOME",
            categoryId: incomeCategory.id,
            description: `${corteService.name} — Cliente Demonstração (${slot.code})`,
            amountCents: corteService.priceCents,
            status: "PAID",
            competenceDate: new Date(
              startsAt.toISOString().slice(0, 10) + "T00:00:00.000Z",
            ),
            paidAt: endsAt,
            method: slot.hour === 10 ? "PIX" : "CREDIT",
            appointmentId: appointment.id,
            paymentId: payment.id,
          },
        });
      });
    }

    console.info("[seed:demo] 2 atendimentos concluídos com receita registrada.");
  }

  const demoExpenses = [
    {
      description: "Compra de produtos — demonstração",
      amountCents: 18000,
      status: "PAID" as const,
      category: "Compra de produtos",
      dueDate: null,
    },
    {
      description: "Conta de energia — demonstração",
      amountCents: 24500,
      status: "PENDING" as const,
      category: "Energia",
      dueDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10),
    },
    {
      description: "Internet — demonstração",
      amountCents: 12000,
      status: "PENDING" as const,
      category: "Internet",
      dueDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10),
    },
  ];

  for (const expense of demoExpenses) {
    const existing = await prisma.financialTransaction.findFirst({
      where: { description: expense.description },
      select: { id: true },
    });
    if (existing) continue;

    const category = await prisma.financialCategory.findFirst({
      where: { name: expense.category, type: "EXPENSE" },
      select: { id: true },
    });

    await prisma.financialTransaction.create({
      data: {
        type: "EXPENSE",
        categoryId: category?.id ?? null,
        description: expense.description,
        amountCents: expense.amountCents,
        status: expense.status,
        competenceDate: new Date(
          new Date().toISOString().slice(0, 10) + "T00:00:00.000Z",
        ),
        dueDate: expense.dueDate
          ? new Date(`${expense.dueDate}T00:00:00.000Z`)
          : null,
        paidAt: expense.status === "PAID" ? new Date() : null,
        method: expense.status === "PAID" ? "PIX" : null,
      },
    });
  }

  console.info(`[seed:demo] ${demoExpenses.length} despesas de demonstração garantidas.`);
  console.info("[seed:demo] Concluído. Nenhum dado real foi criado.");
}
