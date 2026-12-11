"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Search, ShieldCheck } from "lucide-react";
import type { AuditRow } from "@/server/services/user-admin-service";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { formatDateTimePtBr } from "@/lib/format";

export function AuditViewer({
  initialLogs,
  entities,
}: {
  initialLogs: AuditRow[];
  entities: string[];
}) {
  const [logs, setLogs] = useState(initialLogs);
  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<AuditRow | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (action.trim()) params.set("action", action.trim());
      if (entity) params.set("entity", entity);
      if (from) params.set("from", from);
      if (to) params.set("to", to);

      const response = await fetch(`/api/v1/admin/audit?${params.toString()}`);
      if (response.ok) {
        const body = (await response.json()) as { logs: AuditRow[] };
        setLogs(body.logs);
      }
    } finally {
      setLoading(false);
    }
  }, [action, entity, from, to]);

  useEffect(() => {
    const timer = setTimeout(() => void refresh(), 350);
    return () => clearTimeout(timer);
  }, [refresh]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Plataforma</p>
          <h1 className="mt-1.5 font-display text-3xl text-cream-50">Auditoria</h1>
          <p className="mt-1 text-sm text-ink-400">
            {logs.length} registro(s) · imutáveis, gravados na mesma transação da ação
          </p>
        </div>
        {loading ? (
          <Loader2 className="size-4 animate-spin text-ink-500" aria-hidden />
        ) : null}
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-500"
            aria-hidden
          />
          <Input
            value={action}
            onChange={(event) => setAction(event.target.value)}
            placeholder="Ação (ex.: service.update)"
            className="pl-9"
            aria-label="Filtrar por ação"
          />
        </div>

        <Select
          value={entity}
          onChange={(event) => setEntity(event.target.value)}
          aria-label="Filtrar por entidade"
        >
          <option value="">Todas as entidades</option>
          {entities.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </Select>

        <Input
          type="date"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
          aria-label="De"
        />
        <Input
          type="date"
          value={to}
          onChange={(event) => setTo(event.target.value)}
          aria-label="Até"
        />
      </div>

      <ul className="mt-4 divide-y divide-ink-800 overflow-hidden rounded-lg border border-ink-700 bg-ink-900">
        {logs.length === 0 ? (
          <li className="px-5 py-10 text-center text-sm text-ink-400">
            Nenhum registro para os filtros aplicados.
          </li>
        ) : (
          logs.map((log) => (
            <li key={log.id}>
              <button
                type="button"
                onClick={() => setDetail(log)}
                className="flex w-full flex-wrap items-start justify-between gap-3 px-4 py-3 text-left transition hover:bg-ink-800"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-ink-800 text-ink-400">
                    <ShieldCheck className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs text-brass-300">{log.action}</p>
                    <p className="truncate text-sm text-cream-100">
                      {log.actorName ?? "Sistema"}
                      {log.actorEmail ? (
                        <span className="text-ink-500"> · {log.actorEmail}</span>
                      ) : null}
                    </p>
                    <p className="truncate text-xs text-ink-400">
                      {log.entity}
                      {log.entityId ? ` · ${log.entityId.slice(0, 8)}…` : ""}
                      {log.ip ? ` · ${log.ip}` : ""}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="text-xs text-ink-400">
                    {formatDateTimePtBr(new Date(log.createdAt))}
                  </span>
                  {log.actorRole ? <Badge tone="neutral">{log.actorRole}</Badge> : null}
                </div>
              </button>
            </li>
          ))
        )}
      </ul>

      {detail ? (
        <Modal
          open
          onOpenChange={() => setDetail(null)}
          title={detail.action}
          description={`${detail.entity}${detail.entityId ? ` · ${detail.entityId}` : ""}`}
          size="lg"
          footer={<Button onClick={() => setDetail(null)}>Fechar</Button>}
        >
          <div className="space-y-4 text-sm">
            <dl className="grid gap-2 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-ink-500">Autor</dt>
                <dd className="text-cream-100">{detail.actorName ?? "Sistema"}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-500">Papel</dt>
                <dd className="text-cream-100">{detail.actorRole ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-500">Quando</dt>
                <dd className="text-cream-100">
                  {formatDateTimePtBr(new Date(detail.createdAt))}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-500">IP</dt>
                <dd className="text-cream-100">{detail.ip ?? "—"}</dd>
              </div>
            </dl>

            <div>
              <p className="text-xs text-ink-500">Antes</p>
              <pre className="mt-1 max-h-52 overflow-auto rounded-md bg-ink-950 p-3 text-xs text-ink-200">
                {detail.before ? JSON.stringify(detail.before, null, 2) : "—"}
              </pre>
            </div>

            <div>
              <p className="text-xs text-ink-500">Depois</p>
              <pre className="mt-1 max-h-52 overflow-auto rounded-md bg-ink-950 p-3 text-xs text-ink-200">
                {detail.after ? JSON.stringify(detail.after, null, 2) : "—"}
              </pre>
            </div>

            <p className="text-xs text-ink-500">
              Senhas, hashes e tokens nunca são registrados na auditoria.
            </p>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
