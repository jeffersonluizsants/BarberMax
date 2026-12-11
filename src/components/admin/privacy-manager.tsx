"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Search, ShieldAlert, UserRoundX } from "lucide-react";
import type { CustomerRow } from "@/server/services/customer-service";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

/**
 * Anonimização LGPD (art. 18).
 *
 * Apaga dados pessoais preservando o histórico financeiro exigido por lei.
 * Ação irreversível — exige confirmação digitada.
 */
export function PrivacyManager() {
  const [query, setQuery] = useState("");
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [target, setTarget] = useState<CustomerRow | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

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

  useEffect(() => {
    const timer = setTimeout(() => void search(query), 320);
    return () => clearTimeout(timer);
  }, [query, search]);

  async function anonymize(customer: CustomerRow) {
    const response = await fetch(`/api/v1/admin/customers/${customer.id}`, {
      method: "DELETE",
    });
    const body = (await response.json()) as {
      message?: string;
      error?: { message: string };
    };

    if (!response.ok) {
      setFeedback({
        tone: "error",
        text: body.error?.message ?? "Não foi possível anonimizar.",
      });
      return;
    }

    setFeedback({ tone: "success", text: body.message ?? "Dados anonimizados." });
    setTarget(null);
    await search(query);
  }

  return (
    <div>
      <div>
        <p className="label-eyebrow">LGPD</p>
        <h1 className="mt-1.5 font-display text-3xl text-cream-50">Privacidade</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-400">
          Atende ao direito de eliminação de dados pessoais (art. 18). A
          anonimização remove nome, telefone, e-mail e observações, e desativa a
          conta de acesso. Os registros financeiros e fiscais são preservados.
        </p>
      </div>

      {feedback ? (
        <div className="mt-4">
          <Alert variant={feedback.tone === "success" ? "success" : "error"}>
            {feedback.text}
          </Alert>
        </div>
      ) : null}

      <div className="mt-5 rounded-[var(--radius-card)] border border-[var(--color-status-pending)]/40 bg-[var(--color-status-pending)]/5 p-4">
        <div className="flex items-start gap-3">
          <ShieldAlert
            className="mt-0.5 size-4 shrink-0 text-[var(--color-status-pending)]"
            aria-hidden
          />
          <div className="text-sm text-ink-200">
            <p className="font-medium text-cream-100">Ação irreversível</p>
            <p className="mt-1 text-ink-300">
              Não há como recuperar os dados depois de anonimizados. Confirme a
              identidade do titular e o pedido antes de prosseguir.
            </p>
          </div>
        </div>
      </div>

      <div className="relative mt-5">
        <Search
          className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-500"
          aria-hidden
        />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar cliente por nome, telefone ou e-mail"
          className="pl-9"
          aria-label="Buscar cliente"
        />
        {loading ? (
          <Loader2
            className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-ink-500"
            aria-hidden
          />
        ) : null}
      </div>

      <ul className="mt-4 divide-y divide-ink-800 overflow-hidden rounded-lg border border-ink-700 bg-ink-900">
        {customers.length === 0 ? (
          <li className="px-5 py-10 text-center text-sm text-ink-400">
            Nenhum cliente encontrado.
          </li>
        ) : (
          customers.map((customer) => (
            <li
              key={customer.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm text-cream-100">{customer.name}</p>
                <p className="truncate text-xs text-ink-400">
                  {customer.phone}
                  {customer.email ? ` · ${customer.email}` : ""}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-ink-500">
                  {customer.totalAppointments} atendimento(s)
                </span>
                {customer.hasAccount ? <Badge tone="brass">Tem conta</Badge> : null}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setTarget(customer)}
                >
                  <UserRoundX aria-hidden />
                  Anonimizar
                </Button>
              </div>
            </li>
          ))
        )}
      </ul>

      {target ? (
        <AnonymizeModal
          customer={target}
          onClose={() => setTarget(null)}
          onConfirm={() => anonymize(target)}
        />
      ) : null}
    </div>
  );
}

function AnonymizeModal({
  customer,
  onClose,
  onConfirm,
}: {
  customer: CustomerRow;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);

  const matches = confirmation.trim().toUpperCase() === "ANONIMIZAR";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!matches) return;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={onClose}
      title="Anonimizar dados"
      description={customer.name}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="anonymize-form"
            variant="danger"
            disabled={busy || !matches}
          >
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Anonimizar definitivamente
          </Button>
        </>
      }
    >
      <form id="anonymize-form" onSubmit={handleSubmit} className="space-y-4">
        <Alert variant="error">
          Nome, telefone, e-mail e observações serão substituídos. A conta de
          acesso será desativada e as sessões revogadas.
        </Alert>

        <p className="text-sm text-ink-300">
          Digite <strong className="text-cream-100">ANONIMIZAR</strong> para
          confirmar.
        </p>

        <Input
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          placeholder="ANONIMIZAR"
          aria-label="Confirmação"
          autoComplete="off"
        />
      </form>
    </Modal>
  );
}
