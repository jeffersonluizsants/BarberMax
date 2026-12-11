"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Pencil, Plus, Search, UserRound } from "lucide-react";
import type { CustomerDetail, CustomerRow } from "@/server/services/customer-service";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/select";
import { FormField } from "@/components/ui/field";
import { Alert } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { formatCents, formatDateTimePtBr } from "@/lib/format";

type ApiError = { error?: { message: string; fieldErrors?: Record<string, string[]> } };

export function CustomersManager({ initial }: { initial: CustomerRow[] }) {
  const [customers, setCustomers] = useState(initial);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<CustomerDetail | null>(null);
  const [editing, setEditing] = useState<CustomerDetail | "new" | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const search = useCallback(async (value: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (value.trim()) params.set("q", value.trim());
      const response = await fetch(`/api/v1/admin/customers?${params.toString()}`);
      if (response.ok) {
        const body = (await response.json()) as { customers: CustomerRow[] };
        setCustomers(body.customers);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Busca com debounce simples para não disparar a cada tecla.
  useEffect(() => {
    const timer = setTimeout(() => {
      void search(query);
    }, 300);
    return () => clearTimeout(timer);
  }, [query, search]);

  async function openDetail(customer: CustomerRow) {
    const response = await fetch(`/api/v1/admin/customers/${customer.id}`);
    if (!response.ok) return;
    const body = (await response.json()) as { customer: CustomerDetail };
    setSelected(body.customer);
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Relacionamento</p>
          <h1 className="mt-1.5 font-display text-3xl text-cream-50">Clientes</h1>
          <p className="mt-1 text-sm text-ink-400">
            {customers.length} cliente(s) listado(s)
          </p>
        </div>

        <Button onClick={() => setEditing("new")}>
          <Plus aria-hidden />
          Novo cliente
        </Button>
      </div>

      {feedback ? (
        <div className="mt-4">
          <Alert variant="success">{feedback}</Alert>
        </div>
      ) : null}

      <div className="relative mt-6">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-500" aria-hidden />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar por nome, telefone ou e-mail"
          className="pl-9"
          aria-label="Buscar clientes"
        />
        {loading ? (
          <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-ink-500" aria-hidden />
        ) : null}
      </div>

      <div className="mt-4 overflow-hidden rounded-lg border border-ink-700">
        {customers.length === 0 ? (
          <p className="bg-ink-900 px-5 py-10 text-center text-sm text-ink-400">
            Nenhum cliente encontrado.
          </p>
        ) : (
          <ul className="divide-y divide-ink-800 bg-ink-900">
            {customers.map((customer) => (
              <li key={customer.id}>
                <button
                  type="button"
                  onClick={() => openDetail(customer)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-ink-800"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink-800 text-ink-300">
                      <UserRound className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm text-cream-100">{customer.name}</p>
                      <p className="truncate text-xs text-ink-400">
                        {customer.phone}
                        {customer.email ? ` · ${customer.email}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-ink-400">
                    <span>{customer.totalAppointments} atendimento(s)</span>
                    {customer.hasAccount ? (
                      <span className="rounded-full border border-brass-500/40 px-2 py-0.5 text-[0.625rem] uppercase tracking-wide text-brass-300">
                        App
                      </span>
                    ) : null}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {selected ? (
        <CustomerDetailModal
          customer={selected}
          onClose={() => setSelected(null)}
          onEdit={() => {
            setEditing(selected);
            setSelected(null);
          }}
        />
      ) : null}

      {editing ? (
        <CustomerFormModal
          customer={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async (message) => {
            setEditing(null);
            setFeedback(message);
            await search(query);
          }}
        />
      ) : null}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function CustomerDetailModal({
  customer,
  onClose,
  onEdit,
}: {
  customer: CustomerDetail;
  onClose: () => void;
  onEdit: () => void;
}) {
  return (
    <Modal
      open
      onOpenChange={onClose}
      title={customer.name}
      description={customer.phone}
      size="lg"
      footer={
        <Button variant="secondary" onClick={onEdit}>
          <Pencil aria-hidden />
          Editar cadastro
        </Button>
      }
    >
      <div className="space-y-5">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-ink-500">E-mail</dt>
            <dd className="text-cream-100">{customer.email ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-500">Nascimento</dt>
            <dd className="text-cream-100">
              {customer.birthDate
                ? customer.birthDate.split("-").reverse().join("/")
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-500">Conta no app</dt>
            <dd className="text-cream-100">{customer.hasAccount ? "Sim" : "Não"}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-500">Consentimento LGPD</dt>
            <dd className="text-cream-100">
              {customer.lgpdConsentAt
                ? new Date(customer.lgpdConsentAt).toLocaleDateString("pt-BR")
                : "Não registrado"}
            </dd>
          </div>
        </dl>

        {customer.notes ? (
          <div>
            <p className="text-xs text-ink-500">Observações internas</p>
            <p className="mt-1 rounded-md bg-ink-800 px-3 py-2 text-sm text-ink-200">
              {customer.notes}
            </p>
          </div>
        ) : null}

        <div>
          <h3 className="text-sm font-medium text-cream-100">Histórico de atendimentos</h3>
          {customer.appointments.length === 0 ? (
            <p className="mt-2 text-sm text-ink-400">Nenhum atendimento registrado.</p>
          ) : (
            <ul className="mt-2 divide-y divide-ink-800 rounded-md border border-ink-700">
              {customer.appointments.map((appointment) => (
                <li
                  key={appointment.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="text-cream-100">{appointment.serviceName}</p>
                    <p className="text-xs text-ink-400">
                      {formatDateTimePtBr(new Date(appointment.startsAt))} ·{" "}
                      {appointment.professionalName}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-ink-300">
                      {formatCents(appointment.priceCents)}
                    </span>
                    <StatusBadge status={appointment.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function CustomerFormModal({
  customer,
  onClose,
  onSaved,
}: {
  customer: CustomerDetail | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const isEdit = Boolean(customer);

  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(
    customer ? formatPhoneInput(customer.phone) : "",
  );
  const [email, setEmail] = useState(customer?.email ?? "");
  const [birthDate, setBirthDate] = useState(customer?.birthDate ?? "");
  const [notes, setNotes] = useState(customer?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const payload = {
      name: name.trim(),
      phone,
      email: email.trim() || null,
      birthDate: birthDate || null,
      notes: notes.trim() || null,
    };

    setBusy(true);
    try {
      const response = await fetch(
        isEdit ? `/api/v1/admin/customers/${customer!.id}` : "/api/v1/admin/customers",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      const body = (await response.json()) as ApiError;

      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível salvar.");
        if (body.error?.fieldErrors) setFieldErrors(body.error.fieldErrors);
        return;
      }

      await onSaved(isEdit ? "Cliente atualizado." : "Cliente cadastrado.");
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
      title={isEdit ? "Editar cliente" : "Novo cliente"}
      description={
        isEdit ? undefined : "Para quem agenda por telefone ou WhatsApp."
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" form="customer-form" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Salvar
          </Button>
        </>
      }
    >
      <form id="customer-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? <Alert variant="error">{error}</Alert> : null}

        <FormField label="Nome completo" htmlFor="c-name" error={fieldErrors.name?.[0]}>
          <Input
            id="c-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </FormField>

        <FormField
          label="Telefone (WhatsApp)"
          htmlFor="c-phone"
          error={fieldErrors.phone?.[0]}
          hint="Com DDD."
        >
          <Input
            id="c-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            inputMode="tel"
            placeholder="(71) 99999-0000"
            required
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="E-mail" htmlFor="c-email" error={fieldErrors.email?.[0]}>
            <Input
              id="c-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="opcional"
            />
          </FormField>

          <FormField label="Nascimento" htmlFor="c-birth" error={fieldErrors.birthDate?.[0]}>
            <Input
              id="c-birth"
              type="date"
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
            />
          </FormField>
        </div>

        <FormField
          label="Observações internas"
          htmlFor="c-notes"
          error={fieldErrors.notes?.[0]}
          hint="Visível apenas para a barbearia."
        >
          <Textarea
            id="c-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={2000}
          />
        </FormField>
      </form>
    </Modal>
  );
}

/** 5571999990001 → (71) 99999-0001 */
function formatPhoneInput(stored: string): string {
  const digits = stored.replace(/\D/g, "");
  const local = digits.startsWith("55") ? digits.slice(2) : digits;

  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return stored;
}
