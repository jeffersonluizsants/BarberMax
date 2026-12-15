import Link from "next/link";
import { Scissors } from "lucide-react";
import {
  getCurrentPermissions,
  requireStaffAccess,
} from "@/server/auth/guards";
import { can, defaultHomeFor, hasAnyPermission, type Permission, type Role } from "@/domain/permissions";
import { LogoutButton } from "@/components/layout/logout-button";
import { ThemeToggle } from "@/components/layout/theme-toggle";

type NavItem = {
  href: string;
  label: string;
  /** Basta ter uma destas permissões. */
  anyOf?: Permission[];
  /** Exige esta permissão. */
  permission?: Permission;
};

const NAV: NavItem[] = [
  { href: "/painel", label: "Dashboard", permission: "appointments:read:any" },
  {
    href: "/painel/agenda",
    label: "Agenda",
    anyOf: ["appointments:read:any", "appointments:read:own"],
  },
  { href: "/painel/servicos", label: "Serviços", permission: "services:write" },
  { href: "/painel/clientes", label: "Clientes", permission: "customers:read" },
  { href: "/painel/fidelidade", label: "Fidelidade", permission: "loyalty:read" },
  { href: "/painel/pedidos", label: "Pedidos", permission: "orders:read" },
  { href: "/painel/assinaturas", label: "Assinaturas", permission: "subscriptions:read" },
  { href: "/painel/estoque", label: "Estoque", permission: "stock:read" },
  { href: "/painel/financeiro", label: "Financeiro", permission: "finance:read" },
  { href: "/painel/relatorios", label: "Relatórios", permission: "reports:read" },
  { href: "/painel/equipe", label: "Equipe", permission: "team:read" },
  {
    href: "/painel/configuracoes",
    label: "Configurações",
    permission: "settings:write",
  },
];

export default async function StaffLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Barbeiro (agenda própria), recepção (agenda geral), proprietário e admin
  // compartilham o mesmo shell. O que cada um vê é filtrado por permissão.
  const context = await requireStaffAccess();

  const permissions = await getCurrentPermissions();
  const homeHref = defaultHomeFor(context.user.roles as Role[]);
  const visibleNav = NAV.filter((item) =>
    item.anyOf
      ? hasAnyPermission(permissions, item.anyOf)
      : item.permission
        ? can(permissions, item.permission)
        : true,
  );

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <aside className="border-b border-ink-700 bg-ink-900 lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-4 py-4">
          <Link href={homeHref} className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-full border border-brass-500/40 bg-ink-950">
              <Scissors className="size-3.5 text-brass-400" aria-hidden />
            </span>
            <span className="font-display text-base text-cream-50">
              Barber<span className="text-brass-400">Max</span>
            </span>
          </Link>
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <div className="lg:hidden">
              <LogoutButton />
            </div>
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible lg:pb-0">
          {visibleNav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="whitespace-nowrap rounded-md px-3 py-2 text-sm text-ink-200 transition hover:bg-ink-800 hover:text-cream-50"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden border-t border-ink-700 px-3 py-4 lg:mt-auto lg:block">
          <p className="truncate px-1 text-xs text-ink-400">{context.user.email}</p>
          <div className="mt-2">
            <LogoutButton />
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1 p-5 lg:p-8">{children}</div>
    </div>
  );
}
