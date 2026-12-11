import { prisma } from "@/server/db/client";
import {
  ALL_PERMISSIONS,
  PERMISSIONS,
  ROLES,
  ROLE_PERMISSIONS,
  type Role,
} from "@/domain/permissions";

/**
 * Seed de referência — IDEMPOTENTE e seguro para rodar em produção.
 *
 * Cria apenas dados estruturais:
 *  · papéis e permissões
 *  · categorias de serviço e financeiras do sistema
 *  · configuração singleton da barbearia
 *  · horário de funcionamento padrão
 *
 * NUNCA cria usuários, senhas ou dados fictícios de clientes.
 */
export async function seedReference(): Promise<void> {
  console.info("[seed] Iniciando seed de referência…");

  // ── Permissões ────────────────────────────────────────────────────────────
  for (const code of ALL_PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code },
      update: { description: PERMISSIONS[code] },
      create: { code, description: PERMISSIONS[code] },
    });
  }
  console.info(`[seed] ${ALL_PERMISSIONS.length} permissões garantidas.`);

  // ── Papéis ────────────────────────────────────────────────────────────────
  for (const [code, meta] of Object.entries(ROLES) as [Role, (typeof ROLES)[Role]][]) {
    await prisma.role.upsert({
      where: { code },
      update: { name: meta.name, description: meta.description },
      create: { code, name: meta.name, description: meta.description, isSystem: true },
    });
  }
  console.info(`[seed] ${Object.keys(ROLES).length} papéis garantidos.`);

  // ── Vínculos papel ↔ permissão ────────────────────────────────────────────
  for (const roleCode of Object.keys(ROLE_PERMISSIONS) as Role[]) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { code: roleCode },
      select: { id: true },
    });

    const permissions = await prisma.permission.findMany({
      where: { code: { in: ROLE_PERMISSIONS[roleCode] } },
      select: { id: true },
    });

    // Reconcilia: remove vínculos que não pertencem mais ao papel.
    await prisma.rolePermission.deleteMany({
      where: {
        roleId: role.id,
        permissionId: { notIn: permissions.map((p) => p.id) },
      },
    });

    for (const permission of permissions) {
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: role.id,
            permissionId: permission.id,
          },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }
  console.info("[seed] Vínculos papel ↔ permissão reconciliados.");

  // ── Categorias de serviço ─────────────────────────────────────────────────
  const serviceCategories = ["Cabelo", "Barba", "Sobrancelha", "Tratamentos", "Combos"];
  for (const name of serviceCategories) {
    await prisma.serviceCategory.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }
  console.info(`[seed] ${serviceCategories.length} categorias de serviço garantidas.`);

  // ── Categorias financeiras ────────────────────────────────────────────────
  const incomeCategories = [
    "Serviços",
    "Venda de produtos",
    "Outras receitas",
    "Estornos",
  ];
  const expenseCategories = [
    "Aluguel",
    "Energia",
    "Água",
    "Internet",
    "Compra de produtos",
    "Manutenção",
    "Materiais de consumo",
    "Marketing",
    "Impostos",
    "Outras despesas",
  ];

  for (const name of incomeCategories) {
    await prisma.financialCategory.upsert({
      where: { name_type: { name, type: "INCOME" } },
      update: {},
      create: { name, type: "INCOME", isSystem: true },
    });
  }

  for (const name of expenseCategories) {
    await prisma.financialCategory.upsert({
      where: { name_type: { name, type: "EXPENSE" } },
      update: {},
      create: { name, type: "EXPENSE", isSystem: true },
    });
  }
  console.info(
    `[seed] ${incomeCategories.length + expenseCategories.length} categorias financeiras garantidas.`,
  );

  // ── Configuração da barbearia (singleton) ─────────────────────────────────
  const settings = await prisma.businessSetting.findUnique({ where: { id: "1" } });

  if (!settings) {
    await prisma.businessSetting.create({
      data: {
        id: "1",
        tradeName: "BarberMax",
        timezone: "America/Bahia",
        currency: "BRL",
        slotGranularityMin: 15,
        minLeadTimeMin: 60,
        maxAdvanceDays: 60,
        cancelMinHours: 4,
        rescheduleMinHours: 4,
      },
    });
    console.info("[seed] Configuração da barbearia criada.");
  } else {
    console.info("[seed] Configuração da barbearia já existia (preservada).");
  }

  // ── Horário de funcionamento padrão ───────────────────────────────────────
  // Domingo fechado; segunda a sábado 09:00–19:00 com pausa às 12:00–13:00.
  const defaultHours = [
    { weekday: 0, isOpen: false, openTime: "09:00", closeTime: "19:00" },
    { weekday: 1, isOpen: true, openTime: "09:00", closeTime: "19:00" },
    { weekday: 2, isOpen: true, openTime: "09:00", closeTime: "19:00" },
    { weekday: 3, isOpen: true, openTime: "09:00", closeTime: "19:00" },
    { weekday: 4, isOpen: true, openTime: "09:00", closeTime: "19:00" },
    { weekday: 5, isOpen: true, openTime: "09:00", closeTime: "20:00" },
    { weekday: 6, isOpen: true, openTime: "08:00", closeTime: "18:00" },
  ];

  const existingHours = await prisma.businessHour.count({
    where: { professionalId: null },
  });

  if (existingHours === 0) {
    await prisma.businessHour.createMany({
      data: defaultHours.map((hour) => ({
        professionalId: null,
        weekday: hour.weekday,
        isOpen: hour.isOpen,
        openTime: hour.openTime,
        closeTime: hour.closeTime,
        breakStart: hour.isOpen ? "12:00" : null,
        breakEnd: hour.isOpen ? "13:00" : null,
      })),
    });
    console.info("[seed] Horário de funcionamento padrão criado.");
  } else {
    console.info("[seed] Horário de funcionamento já existia (preservado).");
  }

  console.info("[seed] Seed de referência concluído.");
}
