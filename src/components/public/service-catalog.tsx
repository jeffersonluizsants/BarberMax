import Link from "next/link";
import { Clock, Scissors } from "lucide-react";
import {
  groupServicesByCategory,
  type PublicService,
} from "@/server/services/catalog-service";
import { formatCents, formatDuration } from "@/lib/format";

export function ServiceCatalog({ services }: { services: PublicService[] }) {
  const groups = groupServicesByCategory(services);

  if (services.length === 0) {
    return (
      <div className="rounded-lg border border-ink-700 bg-ink-900 p-6 text-sm text-ink-400">
        Os serviços serão publicados em breve.
      </div>
    );
  }

  return (
    <div className="space-y-10">
      {groups.map((group) => (
        <section key={group.category}>
          <div className="mb-4 flex items-center gap-3">
            <h3 className="font-display text-xl text-cream-50">{group.category}</h3>
            <span className="h-px flex-1 rule-brass opacity-40" aria-hidden />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {group.services.map((service) => (
              <article
                key={service.id}
                className="group flex flex-col justify-between rounded-lg border border-ink-700 bg-ink-900 p-4 transition hover:border-brass-500/40"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h4 className="font-medium text-cream-50">{service.name}</h4>
                    <span className="shrink-0 font-display text-lg text-brass-300">
                      {formatCents(service.priceCents)}
                    </span>
                  </div>

                  {service.description ? (
                    <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-ink-400">
                      {service.description}
                    </p>
                  ) : null}

                  <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-300">
                    <Clock className="size-3" aria-hidden />
                    {formatDuration(service.durationMin)}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between gap-3">
                  {service.professionals.length > 0 ? (
                    <div className="flex items-center gap-1.5">
                      {service.professionals.slice(0, 3).map((professional) => (
                        <span
                          key={professional.id}
                          title={professional.displayName}
                          className="grid size-6 place-items-center rounded-full text-[0.6rem] font-semibold"
                          style={{
                            backgroundColor: `${professional.color}22`,
                            color: professional.color,
                          }}
                        >
                          {professional.displayName.slice(0, 1).toUpperCase()}
                        </span>
                      ))}
                      {service.professionals.length > 3 ? (
                        <span className="text-xs text-ink-500">
                          +{service.professionals.length - 3}
                        </span>
                      ) : null}
                    </div>
                  ) : (
                    <span />
                  )}

                  <Link
                    href={`/agendar?serviceId=${service.id}`}
                    className="rounded-md border border-brass-500/40 px-3 py-1.5 text-xs font-medium text-brass-300 transition hover:bg-brass-500 hover:text-ink-950"
                  >
                    Agendar
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function CatalogHeading() {
  return (
    <div className="mb-8">
      <div className="flex items-center gap-2">
        <Scissors className="size-4 text-brass-400" aria-hidden />
        <p className="label-eyebrow">Serviços e preços</p>
      </div>
      <h2 className="mt-2 font-display text-3xl text-cream-50">
        Feito para o seu estilo
      </h2>
    </div>
  );
}
