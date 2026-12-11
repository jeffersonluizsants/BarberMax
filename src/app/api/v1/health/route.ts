import { prisma } from "@/server/db/client";
import { handleRoute, jsonOk } from "@/server/http/responses";

/**
 * Healthcheck. Usado pela Vercel e por monitoramento.
 * Não expõe detalhes internos: apenas ok/degraded.
 *
 * Usa uma consulta tipada do Prisma (`businessSetting.findUnique`) em vez de
 * `$queryRaw`. Motivo: durante o boot do servidor o pool `pg` ainda está
 * inicializando e o SQL bruto dispara aviso de depreciação do driver ao
 * competir pela conexão. A consulta tipada usa o mesmo caminho de todas as
 * outras queries da aplicação.
 */
export async function GET(): Promise<Response> {
  return handleRoute(async () => {
    try {
      await prisma.businessSetting.findUnique({
        where: { id: "1" },
        select: { id: true },
      });
      return jsonOk({
        status: "ok",
        database: "up",
        timestamp: new Date().toISOString(),
      });
    } catch {
      return jsonOk(
        {
          status: "degraded",
          database: "down",
          timestamp: new Date().toISOString(),
        },
        503,
      );
    }
  }) as Promise<Response>;
}
