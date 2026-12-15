import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { getCurrentPermissions, requirePagePermission } from "@/server/auth/guards";
import { can } from "@/domain/permissions";
import { LogoutButton } from "@/components/layout/logout-button";
import { ThemeToggle } from "@/components/layout/theme-toggle";

const NAV = [
  { href: "/admin", label: "Dashboard", permission: "platform:admin" as const },
  { href: "/admin/usuarios", label: "Usuários", permission: "users:read" as const },
  { href: "/admin/fidelidade", label: "Fidelidade", permission: "loyalty:manage" as const },
  { href: "/admin/recompensas", label: "Recompensas", permission: "loyalty:manage" as const },
  { href: "/admin/pedidos", label: "Pedidos", permission: "orders:read" as const },
  { href: "/admin/assinaturas", label: "Assinaturas", permission: "subscriptions:read" as const },
  { href: "/admin/planos", label: "Planos", permission: "subscriptions:manage" as const },
  { href: "/admin/auditoria", label: "Auditoria", permission: "audit:read" as const },
  { href: "/admin/relatorios", label: "Relatórios", permission: "reports:read" as const },
  { href: "/admin/privacidade", label: "Privacidade", permission: "users:deactivate" as const },
  { href: "/painel/financeiro", label: "Financeiro", permission: "finance:read" as const },
  { href: "/painel/estoque", label: "Estoque", permission: "stock:read" as const },
  { href: "/painel/configuracoes", label: "Barbearia", permission: "settings:read" as const },
];

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Apenas ADMIN passa daqui. Profissional é redirecionado.
  const context = await requirePagePermission("platform:admin");
  const permissions = await getCurrentPermissions();
  const visibleNav = NAV.filter((item) => can(permissions, item.permission));

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <aside className="border-b border-ink-700 bg-ink-900 lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-4 py-4">
          <Link href="/admin" className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-full border border-brass-500/40 bg-ink-950">
              <ShieldCheck className="size-3.5 text-brass-400" aria-hidden />
            </span>
            <span className="font-display text-base text-cream-50">Admin</span>
          </Link>
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <div className="lg:hidden">
              <LogoutButton />
            </div>
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:pb-0">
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
