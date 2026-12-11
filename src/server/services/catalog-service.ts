import "server-only";

import { prisma } from "@/server/db/client";

/**
 * Catálogo de serviços.
 *
 * Regra: o público vê apenas serviços ativos e não excluídos. O histórico
 * de agendamentos continua válido porque `appointment_items` guarda o
 * snapshot do nome e do preço — inativar um serviço não reescreve o passado.
 */

export type PublicService = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  durationMin: number;
  imageUrl: string | null;
  categoryName: string | null;
  professionals: { id: string; displayName: string; color: string }[];
};

export async function listPublicServices(): Promise<PublicService[]> {
  const rows = await prisma.service.findMany({
    where: {
      isActive: true,
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      description: true,
      priceCents: true,
      durationMin: true,
      imageUrl: true,
      category: { select: { name: true } },
      professionals: {
        where: { professional: { isActive: true } },
        select: {
          professional: {
            select: { id: true, displayName: true, color: true },
          },
        },
      },
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    priceCents: row.priceCents,
    durationMin: row.durationMin,
    imageUrl: row.imageUrl,
    categoryName: row.category?.name ?? null,
    professionals: row.professionals.map((p) => ({
      id: p.professional.id,
      displayName: p.professional.displayName,
      color: p.professional.color,
    })),
  }));
}

/** Agrupa por categoria para a vitrine pública. */
export function groupServicesByCategory(
  services: PublicService[],
): { category: string; services: PublicService[] }[] {
  const map = new Map<string, PublicService[]>();

  for (const service of services) {
    const key = service.categoryName ?? "Outros";
    const list = map.get(key) ?? [];
    list.push(service);
    map.set(key, list);
  }

  return [...map.entries()]
    .map(([category, list]) => ({ category, services: list }))
    .sort((a, b) => a.category.localeCompare(b.category, "pt-BR"));
}
