"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Clock,
  Loader2,
  Plus,
  Receipt,
  TrendingDown,
  TrendingUp,
  Wallet,
  XCircle,
} from "lucide-react";
import type { FinanceSummary, TransactionRow } from "@/server/services/finance-service";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import { FormField } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select, Textarea } from "@/components/ui/select";
import { formatCents, parseMoneyToCents } from "@/domain/money";
import { PAYMENT_METHOD_LABEL } from "@/lib/validations/finance";
import { cn } from "@/lib/utils";

type Category = { id: string; name: string; type: "INCOME" | "EXPENSE" };
type Period = "day" | "week" | "month" | "year";
type Tab = "overview" | "entries";

type ApiError = { error?: { message: string; fieldErrors?: Record<string, string[]> } };

const PERIOD_LABEL: Record<Period, string> = {
  day: "Dia",
  week: "Semana",
  month: "Mês",
  year: "Ano",
};

const STATUS_LABEL: Record<string, string> = {
  PAID: "Pago",
  PENDING: "Pendente",
  CANCELED: "Cancelado",
};

export function FinanceDashboard({
  initialSummary,
  initialTransactions,
  initialCategories,
}: {
  initialSummary: FinanceSummary;
  initialTransactions: TransactionRow[];
  initialCategories: Category[];
}) {
  const [period, setPeriod] = useState<Period>("month");
  const [summary, setSummary] = useState(initialSummary);
  const [transactions, setTransactions] = useState(initialTransactions);
  const [categories, setCategories] = useState(initialCategories);
  const [tab, setTab] = useState<Tab>("overview");
  const [filter, setFilter] = useState<"ALL" | "INCOME" | "EXPENSE">("ALL");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [modal, setModal] = useState<"income" | "expense" | null>(null);
  const [cancelTarget, setCancelTarget] = useState<TransactionRow | null>(null);

  const refresh = useCallback(
    async (nextPeriod: Period = period) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ period: nextPeriod });
        if (filter !== "ALL") params.set("type", filter);

        const [summaryRes, txRes] = await Promise.all([
          fetch(`/api/v1/admin/finance/summary?period=${nextPeriod}`),
          fetch(`/api/v1/admin/finance/transactions?${params.toString()}`),
        ]);

        if (summaryRes.ok) {
          const body = (await summaryRes.json()) as { summary: FinanceSummary };
          setSummary(body.summary);
        }
        if (txRes.ok) {
          const body = (await txRes.json()) as {
            transactions: TransactionRow[];
            categories: Category[];
          };
          setTransactions(body.transactions);
          setCategories(body.categories);
        }
      } finally {
        setLoading(false);
      }
    },
    [period, filter],
  );

  useEffect(() => {
    void refresh(period);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, filter]);

  async function collectPayment(id: string) {
    setLoading(true);
    setFeedback(null);
    try {
      const response = await fetch(`/api/v1/admin/finance/transactions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "pay", method: "CASH" }),
      });
      const body = (await response.json()) as ApiError;
      if (!response.ok) {
        setFeedback({ tone: "error", text: body.error?.message ?? "Não foi possível baixar." });
        return;
      }
      setFeedback({ tone: "success", text: "Despesa baixada." });
      await refresh();
    } finally {
      setLoading(false);
    }
  }

  const chartData = summary.series.map((point) => ({
    date: point.date.slice(8, 10) + "/" + point.date.slice(5, 7),
    Receitas: point.income / 100,
    Despesas: point.expense / 100,
  }));

  const maxMethod = Math.max(1, ...summary.byMethod.map((m) => m.total));

  const cards = [
    {
      label: "Faturamento do dia",
      value: formatCents(summary.revenue.day),
      hint: "receitas pagas hoje",
      icon: Banknote,
    },
    {
      label: "Faturamento da semana",
      value: formatCents(summary.revenue.week),
      hint: "semana corrente",
      icon: TrendingUp,
    },
    {
      label: "Faturamento do mês",
      value: formatCents(summary.revenue.month),
      hint: `${summary.monthComparison.changePercent >= 0 ? "+" : ""}${summary.monthComparison.changePercent}% vs. mês anterior`,
      icon: TrendingUp,
      tone:
        summary.monthComparison.changePercent >= 0 ? ("success" as const) : ("danger" as const),
    },
    {
      label: "Faturamento do ano",
      value: formatCents(summary.revenue.year),
      hint: "ano corrente",
      icon: TrendingUp,
    },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Caixa</p>
          <h1 className="mt-1.5 font-display text-3xl text-cream-50">Financeiro</h1>
          <p className="mt-1 text-sm text-ink-400">
            {summary.period.label} · {summary.pendingAppointments} atendimento(s) em aberto
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-ink-600 p-0.5">
            {(["day", "week", "month", "year"] as Period[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriod(key)}
                className={cn(
                  "rounded px-2.5 py-1.5 text-xs transition",
                  period === key
                    ? "bg-brass-500 text-ink-950"
                    : "text-ink-300 hover:text-cream-50",
                )}
              >
                {PERIOD_LABEL[key]}
              </button>
            ))}
          </div>

          <Button variant="secondary" onClick={() => setModal("expense")}>
            <Plus aria-hidden />
            Despesa
          </Button>
          <Button onClick={() => setModal("income")}>
            <Plus aria-hidden />
            Receita
          </Button>
        </div>
      </div>

      {feedback ? (
        <div className="mt-4">
          <Alert variant={feedback.tone === "success" ? "success" : "error"}>
            {feedback.text}
          </Alert>
        </div>
      ) : null}

      <div className="mt-5 flex gap-1 border-b border-ink-800">
        {(
          [
            ["overview", "Visão geral"],
            ["entries", "Lançamentos"],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm transition",
              tab === key
                ? "border-brass-500 text-cream-50"
                : "border-transparent text-ink-400 hover:text-cream-100",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <div className="mt-5 space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {cards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-4"
                >
                  <div className="flex items-start justify-between">
                    <p className="text-[0.6875rem] uppercase tracking-[0.12em] text-ink-400">
                      {card.label}
                    </p>
                    <Icon className="size-4 text-ink-500" aria-hidden />
                  </div>
                  <p className="mt-2 font-display text-xl text-cream-50">{card.value}</p>
                  <p
                    className={cn(
                      "mt-0.5 text-[0.6875rem]",
                      card.tone === "success"
                        ? "text-[var(--color-status-confirmed)]"
                        : card.tone === "danger"
                          ? "text-[var(--color-status-canceled)]"
                          : "text-ink-500",
                    )}
                  >
                    {card.hint}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Resultado do período */}
          <div className="grid gap-3 lg:grid-cols-4">
            <div className="rounded-[var(--radius-card)] border border-[var(--color-status-confirmed)]/30 bg-[var(--color-status-confirmed)]/5 p-4">
              <p className="text-[0.6875rem] uppercase tracking-[0.12em] text-ink-400">
                Recebido no período
              </p>
              <p className="mt-1.5 font-display text-xl text-[var(--color-status-confirmed)]">
                {formatCents(summary.received)}
              </p>
            </div>

            <div className="rounded-[var(--radius-card)] border border-[var(--color-status-pending)]/30 bg-[var(--color-status-pending)]/5 p-4">
              <p className="text-[0.6875rem] uppercase tracking-[0.12em] text-ink-400">
                A receber
              </p>
              <p className="mt-1.5 font-display text-xl text-[var(--color-status-pending)]">
                {formatCents(summary.receivable)}
              </p>
            </div>

            <div className="rounded-[var(--radius-card)] border border-[var(--color-status-canceled)]/30 bg-[var(--color-status-canceled)]/5 p-4">
              <p className="text-[0.6875rem] uppercase tracking-[0.12em] text-ink-400">
                Despesas pagas
              </p>
              <p className="mt-1.5 font-display text-xl text-[var(--color-status-canceled)]">
                {formatCents(summary.expensesPaid)}
              </p>
              {summary.expensesPending > 0 ? (
                <p className="mt-0.5 text-[0.6875rem] text-ink-500">
                  + {formatCents(summary.expensesPending)} a pagar
                </p>
              ) : null}
            </div>

            <div
              className={cn(
                "rounded-[var(--radius-card)] border p-4",
                summary.profit >= 0
                  ? "border-ink-600 bg-ink-900"
                  : "border-[var(--color-status-canceled)]/40 bg-ink-900",
              )}
            >
              <p className="text-[0.6875rem] uppercase tracking-[0.12em] text-ink-400">
                Lucro estimado
              </p>
              <p
                className={cn(
                  "mt-1.5 font-display text-xl",
                  summary.profit >= 0
                    ? "text-cream-50"
                    : "text-[var(--color-status-canceled)]",
                )}
              >
                {formatCents(summary.profit)}
              </p>
              <p className="mt-0.5 text-[0.6875rem] text-ink-500">
                receitas − despesas pagas
              </p>
            </div>
          </div>

          {/* Gráfico */}
          <section className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg text-cream-50">Fluxo do período</h2>
              <p className="text-xs text-ink-500">
                Ticket médio {formatCents(summary.averageTicket)} ·{" "}
                {summary.completedAppointments} atendimento(s)
              </p>
            </div>

            {chartData.length === 0 ? (
              <p className="mt-6 text-sm text-ink-400">Sem movimento no período.</p>
            ) : (
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--chart-income)" stopOpacity={0.4} />
                        <stop offset="100%" stopColor="var(--chart-income)" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="expenseFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--chart-expense)" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="var(--chart-expense)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="date"
                      stroke="var(--chart-axis)"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      stroke="var(--chart-axis)"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      width={44}
                      tickFormatter={(value: number) => `R$${value}`}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "var(--chart-tooltip-bg)",
                        border: "1px solid var(--chart-grid)",
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                      labelStyle={{ color: "var(--chart-tooltip-text)" }}
                      formatter={(value, name) => [
                        formatCents(Math.round(Number(value) * 100)),
                        String(name),
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="Receitas"
                      stroke="var(--chart-income)"
                      strokeWidth={2}
                      fill="url(#incomeFill)"
                    />
                    <Area
                      type="monotone"
                      dataKey="Despesas"
                      stroke="var(--chart-expense)"
                      strokeWidth={2}
                      fill="url(#expenseFill)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* Formas de pagamento */}
          <section className="rounded-[var(--radius-card)] border border-ink-700 bg-ink-900 p-5">
            <h2 className="font-display text-lg text-cream-50">Receita por forma de pagamento</h2>

            {summary.byMethod.length === 0 ? (
              <p className="mt-3 text-sm text-ink-400">Sem receitas no período.</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {summary.byMethod.map((item) => (
                  <li key={item.method}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-cream-100">
                        {PAYMENT_METHOD_LABEL[item.method] ?? item.method}
                      </span>
                      <span className="text-ink-300">{formatCents(item.total)}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-800">
                      <div
                        className="h-full rounded-full bg-brass-500"
                        style={{ width: `${Math.round((item.total / maxMethod) * 100)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : (
        <EntryList
          transactions={transactions}
          filter={filter}
          onFilter={setFilter}
          loading={loading}
          onPay={collectPayment}
          onCancel={setCancelTarget}
          onRefresh={() => refresh()}
        />
      )}

      {modal === "income" ? (
        <EntryFormModal
          kind="income"
          categories={categories.filter((c) => c.type === "INCOME")}
          onClose={() => setModal(null)}
          onSaved={async (message) => {
            setModal(null);
            setFeedback({ tone: "success", text: message });
            await refresh();
          }}
        />
      ) : null}

      {modal === "expense" ? (
        <EntryFormModal
          kind="expense"
          categories={categories.filter((c) => c.type === "EXPENSE")}
          onClose={() => setModal(null)}
          onSaved={async (message) => {
            setModal(null);
            setFeedback({ tone: "success", text: message });
            await refresh();
          }}
        />
      ) : null}

      {cancelTarget ? (
        <CancelModal
          transaction={cancelTarget}
          onClose={() => setCancelTarget(null)}
          onSaved={async (message) => {
            setCancelTarget(null);
            setFeedback({ tone: "success", text: message });
            await refresh();
          }}
        />
      ) : null}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function EntryList({
  transactions,
  filter,
  onFilter,
  loading,
  onPay,
  onCancel,
  onRefresh,
}: {
  transactions: TransactionRow[];
  filter: "ALL" | "INCOME" | "EXPENSE";
  onFilter: (value: "ALL" | "INCOME" | "EXPENSE") => void;
  loading: boolean;
  onPay: (id: string) => Promise<void>;
  onCancel: (transaction: TransactionRow) => void;
  onRefresh: () => Promise<void>;
}) {
  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-md border border-ink-600 p-0.5">
          {(
            [
              ["ALL", "Todos"],
              ["INCOME", "Receitas"],
              ["EXPENSE", "Despesas"],
            ] as ["ALL" | "INCOME" | "EXPENSE", string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => onFilter(key)}
              className={cn(
                "rounded px-2.5 py-1.5 text-xs transition",
                filter === key
                  ? "bg-brass-500 text-ink-950"
                  : "text-ink-300 hover:text-cream-50",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {loading ? <Loader2 className="size-4 animate-spin text-ink-500" aria-hidden /> : null}
          <Button size="sm" variant="secondary" onClick={() => void onRefresh()}>
            Atualizar
          </Button>
        </div>
      </div>

      {transactions.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-ink-700 bg-ink-900/50 p-10 text-center">
          <Receipt className="mx-auto size-8 text-ink-500" aria-hidden />
          <p className="mt-3 text-cream-100">Nenhum lançamento no período.</p>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-ink-800 overflow-hidden rounded-lg border border-ink-700 bg-ink-900">
          {transactions.map((transaction) => {
            const isIncome = transaction.type === "INCOME";
            return (
              <li key={transaction.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className={cn(
                      "mt-0.5 grid size-8 shrink-0 place-items-center rounded-full",
                      isIncome
                        ? "bg-[var(--color-status-confirmed)]/15 text-[var(--color-status-confirmed)]"
                        : "bg-[var(--color-status-canceled)]/15 text-[var(--color-status-canceled)]",
                    )}
                  >
                    {isIncome ? (
                      <ArrowUpRight className="size-4" aria-hidden />
                    ) : (
                      <ArrowDownRight className="size-4" aria-hidden />
                    )}
                  </span>

                  <div className="min-w-0">
                    <p className="truncate text-sm text-cream-100">{transaction.description}</p>
                    <p className="truncate text-xs text-ink-400">
                      {transaction.categoryName ?? "Sem categoria"}
                      {transaction.appointmentCode ? ` · ${transaction.appointmentCode}` : ""}
                      {" · "}
                      {transaction.competenceDate.split("-").reverse().join("/")}
                      {transaction.dueDate
                        ? ` · vence ${transaction.dueDate.split("-").reverse().join("/")}`
                        : ""}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <div className="text-right">
                    <p
                      className={cn(
                        "font-mono text-sm",
                        transaction.status === "CANCELED"
                          ? "text-ink-500 line-through"
                          : isIncome
                            ? "text-[var(--color-status-confirmed)]"
                            : "text-[var(--color-status-canceled)]",
                      )}
                    >
                      {isIncome ? "+" : "−"} {formatCents(transaction.amountCents)}
                    </p>
                    <p className="text-[0.625rem] text-ink-500">
                      {STATUS_LABEL[transaction.status] ?? transaction.status}
                      {transaction.method
                        ? ` · ${PAYMENT_METHOD_LABEL[transaction.method] ?? transaction.method}`
                        : ""}
                    </p>
                  </div>

                  {transaction.status === "PENDING" && !isIncome ? (
                    <Button size="sm" variant="secondary" onClick={() => void onPay(transaction.id)}>
                      <CheckCircle2 aria-hidden />
                      Baixar
                    </Button>
                  ) : null}

                  {transaction.status === "PENDING" ? (
                    <Badge tone="warning">Em aberto</Badge>
                  ) : null}

                  {transaction.status !== "CANCELED" ? (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Cancelar lançamento"
                      onClick={() => onCancel(transaction)}
                    >
                      <XCircle aria-hidden />
                    </Button>
                  ) : (
                    <Badge tone="danger">Cancelado</Badge>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-3 flex items-center gap-1.5 text-[0.6875rem] text-ink-500">
        <Clock className="size-3" aria-hidden />
        Faturamento considera apenas receitas pagas. Lançamentos cancelados não
        entram nos totais.
      </p>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function EntryFormModal({
  kind,
  categories,
  onClose,
  onSaved,
}: {
  kind: "income" | "expense";
  categories: Category[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const isIncome = kind === "income";

  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("CASH");
  const [status, setStatus] = useState<"PAID" | "PENDING">("PAID");
  const [date, setDate] = useState(toDateInput(new Date()));
  const [dueDate, setDueDate] = useState(toDateInput(new Date()));
  const [notes, setNotes] = useState("");
  const [supplier, setSupplier] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const amountCents = parseMoneyToCents(amount);
    if (amountCents === null || amountCents <= 0) {
      setFieldErrors({ amountCents: ["Informe um valor maior que zero."] });
      return;
    }

    const payload = isIncome
      ? {
          kind: "income",
          description,
          categoryId: categoryId || null,
          amountCents,
          method,
          status,
          competenceDate: date,
          paidAt: status === "PAID" ? date : null,
          notes: notes.trim() || null,
        }
      : {
          kind: "expense",
          description,
          categoryId: categoryId || null,
          amountCents,
          method: status === "PAID" ? method : null,
          status,
          dueDate,
          paidAt: status === "PAID" ? date : null,
          notes: notes.trim() || null,
          supplier: supplier.trim() || null,
        };

    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/finance/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = (await response.json()) as ApiError & { message?: string };
      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível salvar.");
        if (body.error?.fieldErrors) setFieldErrors(body.error.fieldErrors);
        return;
      }

      await onSaved(body.message ?? "Lançamento registrado.");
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
      title={isIncome ? "Nova receita" : "Nova despesa"}
      description={
        isIncome
          ? "Entradas que não vêm de atendimento ou venda de produto."
          : "Contas a pagar e custos da operação."
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" form="entry-form" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Salvar
          </Button>
        </>
      }
    >
      <form id="entry-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? <Alert variant="error">{error}</Alert> : null}

        <FormField label="Descrição" htmlFor="e-desc" error={fieldErrors.description?.[0]}>
          <Input
            id="e-desc"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={isIncome ? "Venda de gift card" : "Conta de energia"}
            required
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Valor" htmlFor="e-amount" error={fieldErrors.amountCents?.[0]}>
            <Input
              id="e-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="0,00"
              required
            />
          </FormField>

          <FormField label="Categoria" htmlFor="e-category">
            <Select
              id="e-category"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">Automática</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Situação" htmlFor="e-status">
            <Select
              id="e-status"
              value={status}
              onChange={(event) => setStatus(event.target.value as "PAID" | "PENDING")}
            >
              <option value="PAID">Já {isIncome ? "recebido" : "pago"}</option>
              <option value="PENDING">{isIncome ? "A receber" : "A pagar"}</option>
            </Select>
          </FormField>

          <FormField label={isIncome ? "Data" : "Pagamento"} htmlFor="e-date">
            <Input
              id="e-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </FormField>
        </div>

        {!isIncome ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Vencimento"
              htmlFor="e-due"
              error={fieldErrors.dueDate?.[0]}
            >
              <Input
                id="e-due"
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </FormField>

            <FormField label="Fornecedor" htmlFor="e-supplier">
              <Input
                id="e-supplier"
                value={supplier}
                onChange={(event) => setSupplier(event.target.value)}
              />
            </FormField>
          </div>
        ) : null}

        <FormField label="Forma de pagamento" htmlFor="e-method">
          <Select
            id="e-method"
            value={method}
            onChange={(event) => setMethod(event.target.value)}
            disabled={status === "PENDING" && !isIncome}
          >
            {Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>

        <FormField label="Observações" htmlFor="e-notes">
          <Textarea
            id="e-notes"
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={2000}
          />
        </FormField>
      </form>
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function CancelModal({
  transaction,
  onClose,
  onSaved,
}: {
  transaction: TransactionRow;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (reason.trim().length < 3) {
      setError("Descreva o motivo (mínimo 3 caracteres).");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch(`/api/v1/admin/finance/transactions/${transaction.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", reason: reason.trim() }),
      });

      const body = (await response.json()) as ApiError & { message?: string };
      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível cancelar.");
        return;
      }

      await onSaved(body.message ?? "Lançamento cancelado.");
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
      title="Cancelar lançamento"
      description={transaction.description}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Voltar
          </Button>
          <Button type="submit" form="cancel-form" variant="danger" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Cancelar lançamento
          </Button>
        </>
      }
    >
      <form id="cancel-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert variant="error">{error}</Alert> : null}

        <Alert variant="info">
          O lançamento não é apagado: fica com status <strong>cancelado</strong> e
          sai dos totais. A auditoria é preservada.
        </Alert>

        <FormField label="Motivo" htmlFor="cancel-reason">
          <Input
            id="cancel-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Lançamento duplicado, valor incorreto…"
            required
          />
        </FormField>
      </form>
    </Modal>
  );
}

function toDateInput(date: Date): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bahia",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date);
}
