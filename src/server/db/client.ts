import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/lib/env";

/**
 * NOTA: este módulo NÃO importa `server-only` porque também é usado por
 * scripts CLI (seed, criação de admin) executados fora do bundler do Next.

/**
 * Prisma Client com driver adapter `pg`.
 *
 * Em serverless (Vercel) cada instância cria seu próprio pool. Mantemos o pool
 * pequeno de propósito: o pooler do Neon (PgBouncer) é quem multiplexa as
 * conexões reais. Pool grande aqui esgotaria o banco rapidamente.
 */
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

function createPrismaClient(): PrismaClient {
  const env = getEnv();

  const adapter = new PrismaPg({
    connectionString: env.DATABASE_URL,
    max: env.NODE_ENV === "production" ? 5 : 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    /**
     * Fuso da SESSÃO do PostgreSQL forçado para UTC.
     *
     * Sem isto o banco herda o fuso do sistema operacional (ex.: America/Sao_Paulo).
     * O driver envia instantes como texto sem offset, o banco interpreta como
     * hora local e desloca o valor gravado (exatamente +3h). Na leitura o driver
     * compensa, escondendo o erro na aplicação — mas qualquer consulta SQL direta
     * (relatórios, agenda por dia, faturamento) veria o horário errado.
     *
     * Toda a aplicação trabalha em UTC no banco e converte para
     * America/Bahia apenas na apresentação (src/domain/time.ts).
     */
    options: "-c timezone=UTC",
  });

  return new PrismaClient({
    adapter,
    log:
      env.NODE_ENV === "development"
        ? [{ emit: "stdout", level: "warn" }, { emit: "stdout", level: "error" }]
        : [{ emit: "stdout", level: "error" }],
  });
}

// Reaproveita a instância entre hot reloads em desenvolvimento.
export const prisma: PrismaClient = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
