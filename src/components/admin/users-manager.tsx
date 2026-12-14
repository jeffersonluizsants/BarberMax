"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Copy,
  KeyRound,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  UserCog,
  UserX,
} from "lucide-react";
import type { UserDetail, UserRow } from "@/server/services/user-admin-service";
import type { Role } from "@/domain/permissions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import { FormField } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";

type ApiError = { error?: { message: string; fieldErrors?: Record<string, string[]> } };

const ROLE_LABEL: Record<Role, string> = {
  CLIENT: "Cliente",
  BARBER: "Barbeiro",
  RECEPTIONIST: "Recepcionista",
  PROFESSIONAL: "Profissional",
  ADMIN: "Administrador",
};

const ROLE_TONE: Record<Role, "neutral" | "brass" | "danger"> = {
  CLIENT: "neutral",
  BARBER: "brass",
  RECEPTIONIST: "brass",
  PROFESSIONAL: "brass",
  ADMIN: "danger",
};

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Ativo",
  INACTIVE: "Inativo",
  SUSPENDED: "Suspenso",
  PENDING: "Pendente",
};

export function UsersManager({
  initialUsers,
  currentUserId,
}: {
  initialUsers: UserRow[];
  currentUserId: string;
}) {
  const [users, setUsers] = useState(initialUsers);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<UserDetail | null>(null);
  const [credentials, setCredentials] = useState<{ email: string; password: string } | null>(null);

  const refresh = useCallback(
    async (q = query, role = roleFilter) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set("q", q.trim());
        if (role) params.set("role", role);

        const response = await fetch(`/api/v1/admin/users?${params.toString()}`);
        if (response.ok) {
          const body = (await response.json()) as { users: UserRow[] };
          setUsers(body.users);
        }
      } finally {
        setLoading(false);
      }
    },
    [query, roleFilter],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh(query, roleFilter);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, roleFilter]);

  async function openDetail(user: UserRow) {
    const response = await fetch(`/api/v1/admin/users/${user.id}`);
    if (!response.ok) return;
    const body = (await response.json()) as { user: UserDetail };
    setSelected(body.user);
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Plataforma</p>
          <h1 className="mt-1.5 font-display text-3xl text-cream-50">Usuários</h1>
          <p className="mt-1 text-sm text-ink-400">
            {users.length} conta(s) · apenas ADMIN gerencia acessos
          </p>
        </div>

        <Button onClick={() => setCreateOpen(true)}>
          <Plus aria-hidden />
          Novo usuário
        </Button>
      </div>

      {feedback ? (
        <div className="mt-4">
          <Alert variant={feedback.tone === "success" ? "success" : "error"}>
            {feedback.text}
          </Alert>
        </div>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-500"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por nome, e-mail ou telefone"
            className="pl-9"
            aria-label="Buscar usuários"
          />
        </div>

        <Select
          value={roleFilter}
          onChange={(event) => setRoleFilter(event.target.value)}
          className="w-44"
          aria-label="Filtrar por papel"
        >
          <option value="">Todos os papéis</option>
          <option value="CLIENT">Clientes</option>
          <option value="BARBER">Barbeiros</option>
          <option value="RECEPTIONIST">Recepcionistas</option>
          <option value="PROFESSIONAL">Proprietários</option>
          <option value="ADMIN">Administradores</option>
        </Select>

        {loading ? (
          <Loader2 className="size-4 animate-spin text-ink-500" aria-hidden />
        ) : null}
      </div>

      <ul className="mt-4 divide-y divide-ink-800 overflow-hidden rounded-lg border border-ink-700 bg-ink-900">
        {users.length === 0 ? (
          <li className="px-5 py-10 text-center text-sm text-ink-400">
            Nenhum usuário encontrado.
          </li>
        ) : (
          users.map((user) => (
            <li key={user.id}>
              <button
                type="button"
                onClick={() => openDetail(user)}
                className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-ink-800"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-full",
                      user.status === "ACTIVE"
                        ? "bg-ink-800 text-brass-300"
                        : "bg-ink-800 text-ink-500",
                    )}
                  >
                    {user.roles.includes("ADMIN") ? (
                      <ShieldCheck className="size-4" aria-hidden />
                    ) : (
                      <UserCog className="size-4" aria-hidden />
                    )}
                  </span>

                  <div className="min-w-0">
                    <p className="truncate text-sm text-cream-100">
                      {user.name}
                      {user.id === currentUserId ? (
                        <span className="ml-2 text-[0.625rem] text-brass-400">(você)</span>
                      ) : null}
                    </p>
                    <p className="truncate text-xs text-ink-400">{user.email}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {user.roles.map((role) => (
                    <Badge key={role} tone={ROLE_TONE[role]}>
                      {ROLE_LABEL[role]}
                    </Badge>
                  ))}
                  <Badge tone={user.status === "ACTIVE" ? "success" : "neutral"}>
                    {STATUS_LABEL[user.status] ?? user.status}
                  </Badge>
                </div>
              </button>
            </li>
          ))
        )}
      </ul>

      {createOpen ? (
        <CreateUserModal
          onClose={() => setCreateOpen(false)}
          onCreated={async (result) => {
            setCreateOpen(false);
            setCredentials(result);
            setFeedback({ tone: "success", text: "Usuário criado." });
            await refresh();
          }}
        />
      ) : null}

      {selected ? (
        <UserDetailModal
          user={selected}
          isSelf={selected.id === currentUserId}
          onClose={() => setSelected(null)}
          onChanged={async (message, newPassword) => {
            setFeedback({ tone: "success", text: message });
            if (newPassword) {
              setCredentials({ email: selected.email, password: newPassword });
            }
            const response = await fetch(`/api/v1/admin/users/${selected.id}`);
            if (response.ok) {
              const body = (await response.json()) as { user: UserDetail };
              setSelected(body.user);
            }
            await refresh();
          }}
          onError={(message) => setFeedback({ tone: "error", text: message })}
        />
      ) : null}

      {credentials ? (
        <CredentialsModal credentials={credentials} onClose={() => setCredentials(null)} />
      ) : null}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function CreateUserModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (result: { email: string; password: string }) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Role>("PROFESSIONAL");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          phone: phone.trim() || null,
          role,
        }),
      });

      const body = (await response.json()) as ApiError & {
        temporaryPassword?: string | null;
      };
      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível criar.");
        if (body.error?.fieldErrors) setFieldErrors(body.error.fieldErrors);
        return;
      }

      await onCreated({
        email: email.toLowerCase(),
        password: body.temporaryPassword ?? "(definida pelo usuário)",
      });
    } catch {
      setError("Falha de conexão.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={onClose}
      title="Novo usuário"
      description="A senha temporária é gerada e exibida uma única vez."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" form="user-form" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Criar
          </Button>
        </>
      }
    >
      <form id="user-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? <Alert variant="error">{error}</Alert> : null}

        <FormField label="Nome" htmlFor="u-name" error={fieldErrors.name?.[0]}>
          <Input id="u-name" value={name} onChange={(e) => setName(e.target.value)} required />
        </FormField>

        <FormField label="E-mail" htmlFor="u-email" error={fieldErrors.email?.[0]}>
          <Input
            id="u-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </FormField>

        <FormField label="Telefone" htmlFor="u-phone" error={fieldErrors.phone?.[0]}>
          <Input
            id="u-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="opcional"
          />
        </FormField>

        <FormField label="Papel" htmlFor="u-role">
          <Select
            id="u-role"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
          >
            <option value="CLIENT">Cliente</option>
            <option value="BARBER">Barbeiro</option>
            <option value="RECEPTIONIST">Recepcionista</option>
            <option value="PROFESSIONAL">Proprietário</option>
            <option value="ADMIN">Administrador</option>
          </Select>
        </FormField>
      </form>
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function UserDetailModal({
  user,
  isSelf,
  onClose,
  onChanged,
  onError,
}: {
  user: UserDetail;
  isSelf: boolean;
  onClose: () => void;
  onChanged: (message: string, newPassword?: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [roles, setRoles] = useState<Role[]>(user.roles);
  const [busy, setBusy] = useState(false);

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as ApiError & {
        message?: string;
        temporaryPassword?: string;
      };

      if (!response.ok) {
        onError(payload.error?.message ?? "Não foi possível atualizar.");
        return;
      }

      await onChanged(payload.message ?? "Atualizado.", payload.temporaryPassword);
    } catch {
      onError("Falha de conexão.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={onClose}
      title={user.name}
      description={user.email}
      size="lg"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2">
          {user.roles.map((role) => (
            <Badge key={role} tone={ROLE_TONE[role]}>
              {ROLE_LABEL[role]}
            </Badge>
          ))}
          <Badge tone={user.status === "ACTIVE" ? "success" : "neutral"}>
            {STATUS_LABEL[user.status] ?? user.status}
          </Badge>
          {user.mustChangePassword ? <Badge tone="warning">Troca de senha pendente</Badge> : null}
          {user.anonymized ? <Badge tone="danger">Anonimizado</Badge> : null}
        </div>

        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-ink-500">Cadastro</dt>
            <dd className="text-cream-100">
              {new Date(user.createdAt).toLocaleDateString("pt-BR")}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-500">Último login</dt>
            <dd className="text-cream-100">
              {user.lastLoginAt
                ? new Date(user.lastLoginAt).toLocaleString("pt-BR")
                : "Nunca"}
            </dd>
          </div>
        </dl>

        <div className="space-y-3 rounded-lg border border-ink-700 p-4">
          <h3 className="text-sm font-medium text-cream-100">Dados</h3>

          <FormField label="Nome" htmlFor="d-name">
            <Input id="d-name" value={name} onChange={(e) => setName(e.target.value)} />
          </FormField>

          <FormField label="Telefone" htmlFor="d-phone">
            <Input id="d-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </FormField>

          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => void patch({ action: "update", name, phone: phone || null })}
          >
            Salvar dados
          </Button>
        </div>

        <div className="space-y-3 rounded-lg border border-ink-700 p-4">
          <h3 className="text-sm font-medium text-cream-100">Papéis e permissões</h3>
          <p className="text-xs text-ink-400">
            O papel determina o que o usuário pode fazer. Alterações são auditadas.
          </p>

          <div className="flex flex-wrap gap-2">
            {(["CLIENT", "BARBER", "RECEPTIONIST", "PROFESSIONAL", "ADMIN"] as Role[]).map((role) => {
              const active = roles.includes(role);
              const blocked = isSelf && role === "ADMIN" && active;
              return (
                <button
                  key={role}
                  type="button"
                  disabled={blocked}
                  onClick={() =>
                    setRoles((current) =>
                      current.includes(role)
                        ? current.filter((r) => r !== role)
                        : [...current, role],
                    )
                  }
                  aria-pressed={active}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-xs transition",
                    active
                      ? "border-brass-500 bg-brass-500/15 text-brass-300"
                      : "border-ink-600 text-ink-300 hover:border-ink-500",
                    blocked && "cursor-not-allowed opacity-60",
                  )}
                  title={blocked ? "Você não pode remover seu próprio acesso" : undefined}
                >
                  {ROLE_LABEL[role]}
                </button>
              );
            })}
          </div>

          <Button
            size="sm"
            variant="secondary"
            disabled={busy || roles.length === 0}
            onClick={() => void patch({ action: "roles", roles })}
          >
            Salvar papéis
          </Button>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-ink-800 pt-4">
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => void patch({ action: "reset-password" })}
          >
            <KeyRound aria-hidden />
            Gerar senha temporária
          </Button>

          {user.status === "ACTIVE" ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy || isSelf}
              onClick={() => void patch({ action: "status", status: "INACTIVE" })}
              title={isSelf ? "Você não pode desativar a própria conta" : undefined}
            >
              <UserX aria-hidden />
              Desativar
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => void patch({ action: "status", status: "ACTIVE" })}
            >
              Reativar
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function CredentialsModal({
  credentials,
  onClose,
}: {
  credentials: { email: string; password: string };
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(
        `E-mail: ${credentials.email}\nSenha: ${credentials.password}`,
      );
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={onClose}
      title="Credenciais temporárias"
      description="Exibidas uma única vez."
      size="sm"
      footer={<Button onClick={onClose}>Entendi</Button>}
    >
      <div className="space-y-3">
        <Alert variant="error">
          Anote agora. Esta senha não pode ser recuperada — apenas redefinida.
        </Alert>

        <div className="rounded-md bg-ink-950 px-3 py-2 font-mono text-sm">
          <p className="text-ink-400">E-mail</p>
          <p className="text-cream-100">{credentials.email}</p>
          <p className="mt-2 text-ink-400">Senha</p>
          <p className="text-cream-100">{credentials.password}</p>
        </div>

        <Button size="sm" variant="secondary" onClick={() => void copy()}>
          <Copy aria-hidden />
          {copied ? "Copiado" : "Copiar"}
        </Button>

        <p className="text-xs text-ink-500">
          O usuário será obrigado a trocar a senha no primeiro login.
        </p>
      </div>
    </Modal>
  );
}
