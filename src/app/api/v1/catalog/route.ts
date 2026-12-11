import { listPublicServices } from "@/server/services/catalog-service";
import { listActiveProfessionals } from "@/server/services/availability-service";
import { handleRoute, jsonOk } from "@/server/http/responses";

/**
 * GET /api/v1/catalog
 *
 * Catálogo público: serviços ativos com preço, duração e profissionais
 * habilitados. Não expõe nenhum dado de cliente.
 *
 * Consultas sequenciais de propósito: o driver `pg` não faz pipelining na
 * mesma conexão e avisa sobre depreciação quando recebe duas ao mesmo tempo.
 */
export async function GET(): Promise<Response> {
  return handleRoute(async () => {
    const services = await listPublicServices();
    const professionals = await listActiveProfessionals();

    return jsonOk({ services, professionals });
  }) as Promise<Response>;
}
