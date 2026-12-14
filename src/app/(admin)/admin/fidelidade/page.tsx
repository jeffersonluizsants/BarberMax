import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requirePagePermission } from "@/server/auth/guards";
import { getLoyaltyProgram } from "@/server/services/loyalty-service";
import { listServicesForManagement } from "@/server/services/service-management";
import { LoyaltyProgramForm } from "@/components/admin/loyalty-program-form";

export const metadata = { title: "Programa de fidelidade" };

export default async function AdminLoyaltyPage() {
  await requirePagePermission("loyalty:manage");

  const [program, services] = await Promise.all([
    getLoyaltyProgram(),
    listServicesForManagement(),
  ]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Administração</p>
          <h1 className="mt-1.5 font-display text-3xl text-cream-50">
            Programa de fidelidade
          </h1>
          <p className="mt-1 text-sm text-ink-400">
            Regras comerciais sem tocar no código-fonte
          </p>
        </div>

        <Link
          href="/admin/recompensas"
          className="inline-flex items-center gap-2 rounded-md border border-ink-600 bg-ink-800 px-4 py-2.5 text-sm text-cream-100 transition hover:border-brass-500/50"
        >
          Catálogo de recompensas
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>

      <div className="mt-6 max-w-2xl">
        <LoyaltyProgramForm
          program={program}
          services={services
            .filter((service) => !service.deletedAt)
            .map((service) => ({ id: service.id, name: service.name }))}
        />
      </div>
    </div>
  );
}
