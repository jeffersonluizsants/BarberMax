import Link from "next/link";
import { Clock, MapPin, Phone, Scissors } from "lucide-react";
import { prisma } from "@/server/db/client";
import { listPublicServices } from "@/server/services/catalog-service";
import { CatalogHeading, ServiceCatalog } from "@/components/public/service-catalog";
import { ThemeToggle } from "@/components/layout/theme-toggle";

/** Landing pública com catálogo real (somente serviços ativos). */
export default async function HomePage() {
  const [services, settings] = await Promise.all([
    listPublicServices(),
    prisma.businessSetting.findUnique({
      where: { id: "1" },
      select: {
        tradeName: true,
        phone: true,
        whatsapp: true,
        addressStreet: true,
        addressNumber: true,
        addressDistrict: true,
        addressCity: true,
        addressState: true,
        aboutText: true,
      },
    }),
  ]);

  const address = [
    settings?.addressStreet,
    settings?.addressNumber,
    settings?.addressDistrict,
    settings?.addressCity,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <main className="relative min-h-dvh overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-40 h-[420px] bg-[radial-gradient(ellipse_at_top,rgba(193,154,78,0.18),transparent_65%)]"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-full border border-brass-500/40 bg-ink-900">
            <Scissors className="size-4 text-brass-400" aria-hidden />
          </span>
          <span className="font-display text-lg tracking-tight text-cream-50">
            Barber<span className="text-brass-400">Max</span>
          </span>
        </Link>

        <nav className="flex items-center gap-2">
          <Link href="#servicos" className="hidden rounded-md px-3 py-2 text-sm text-ink-200 transition hover:text-cream-50 sm:block">
            Serviços
          </Link>
          <ThemeToggle />
          <Link href="/login" className="rounded-md px-3 py-2 text-sm text-ink-200 transition hover:text-cream-50">
            Entrar
          </Link>
          <Link
            href="/agendar"
            className="rounded-md bg-brass-500 px-3.5 py-2 text-sm font-medium text-ink-950 transition hover:bg-brass-400"
          >
            Agendar
          </Link>
        </nav>
      </header>

      <section className="relative z-10 mx-auto w-full max-w-6xl px-5 pb-16 pt-12 sm:pt-20">
        <p className="label-eyebrow">Barbearia · Agendamento online</p>

        <h1 className="mt-4 max-w-3xl text-balance font-display text-4xl leading-[1.1] text-cream-50 sm:text-6xl">
          Seu tempo vale mais que uma fila de espera.
        </h1>

        <p className="mt-5 max-w-xl text-pretty text-base leading-relaxed text-ink-300 sm:text-lg">
          Escolha o serviço, veja os horários livres em tempo real e confirme em
          segundos. Sem ligação, sem espera.
        </p>

        <div className="mt-9 flex flex-wrap items-center gap-3">
          <Link
            href="/agendar"
            className="rounded-md bg-brass-500 px-5 py-3 text-sm font-semibold text-ink-950 transition hover:bg-brass-400"
          >
            Agendar agora
          </Link>
          <Link
            href="#servicos"
            className="rounded-md border border-ink-600 px-5 py-3 text-sm font-medium text-cream-100 transition hover:border-brass-500/50 hover:text-cream-50"
          >
            Ver serviços
          </Link>
        </div>
      </section>

      <section id="servicos" className="relative z-10 mx-auto w-full max-w-6xl px-5 pb-16">
        <CatalogHeading />
        <ServiceCatalog services={services} />
      </section>

      <section className="relative z-10 border-t border-ink-800 bg-ink-900/40">
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-5 py-12 sm:grid-cols-3">
          <div>
            <div className="flex items-center gap-2 text-brass-400">
              <Clock className="size-4" aria-hidden />
              <p className="label-eyebrow">Funcionamento</p>
            </div>
            <p className="mt-2 text-sm text-ink-300">
              Segunda a sexta, 9h às 19h
              <br />
              Sábado, 8h às 18h
            </p>
          </div>

          <div>
            <div className="flex items-center gap-2 text-brass-400">
              <MapPin className="size-4" aria-hidden />
              <p className="label-eyebrow">Endereço</p>
            </div>
            <p className="mt-2 text-sm text-ink-300">
              {address || "Endereço a confirmar"}
            </p>
          </div>

          <div>
            <div className="flex items-center gap-2 text-brass-400">
              <Phone className="size-4" aria-hidden />
              <p className="label-eyebrow">Contato</p>
            </div>
            <p className="mt-2 text-sm text-ink-300">
              {settings?.whatsapp || settings?.phone || "Em breve"}
            </p>
          </div>
        </div>
      </section>

      <footer className="relative z-10 border-t border-ink-800 px-5 py-6">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 text-xs text-ink-500">
          <p>© {new Date().getFullYear()} BarberMax</p>
          <div className="flex gap-4">
            <Link href="/termos" className="hover:text-ink-300">
              Termos
            </Link>
            <Link href="/privacidade" className="hover:text-ink-300">
              Privacidade
            </Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
