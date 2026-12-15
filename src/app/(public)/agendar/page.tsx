import Link from "next/link";
import { Scissors } from "lucide-react";
import { listPublicServices } from "@/server/services/catalog-service";
import { getAuthContext } from "@/server/auth/session";
import { BookingWizard } from "@/components/booking/booking-wizard";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export const metadata = { title: "Agendar" };

export default async function BookingPage() {
  const [services, context] = await Promise.all([
    listPublicServices(),
    getAuthContext(),
  ]);

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-8 sm:py-12">
      <header className="mb-8 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-full border border-brass-500/40 bg-ink-900">
            <Scissors className="size-4 text-brass-400" aria-hidden />
          </span>
          <span className="font-display text-lg text-cream-50">
            Barber<span className="text-brass-400">Max</span>
          </span>
        </Link>

        <div className="flex items-center gap-3">
          <ThemeToggle />
          {context ? (
            <Link
              href="/minha-conta"
              className="text-sm text-ink-300 transition hover:text-cream-50"
            >
              Minha conta
            </Link>
          ) : (
            <Link
              href="/login"
              className="text-sm text-brass-400 underline-offset-4 hover:underline"
            >
              Entrar
            </Link>
          )}
        </div>
      </header>

      <div className="mb-7">
        <p className="label-eyebrow">Agendamento</p>
        <h1 className="mt-2 font-display text-3xl text-cream-50">
          Escolha seu serviço
        </h1>
        <p className="mt-1.5 text-sm text-ink-300">
          Leva menos de um minuto. Você recebe a confirmação na hora.
        </p>
      </div>

      <BookingWizard
        services={services}
        isAuthenticated={Boolean(context)}
      />
    </main>
  );
}
