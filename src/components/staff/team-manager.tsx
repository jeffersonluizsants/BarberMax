"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { TeamMemberDetail, TeamMemberRow } from "@/server/services/team-service";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Switch, Textarea } from "@/components/ui/select";
import { FormField } from "@/components/ui/field";
import { Alert, Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type ApiError = { error?: { message: string; fieldErrors?: Record<string, string[]> } };

type ServiceOption = { id: string; name: string; isActive: boolean };

const ROLE_OPTIONS = [
  { value: "BARBER", label: "Barbeiro(a)" },
  { value: "RECEPTIONIST", label: "Recepcionista" },
  { value: "PROFESSIONAL", label: "Proprietário(a)" },
] as const;

const WEEKDAYS = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
];

export function TeamManager({
  initial,
  services,
  canWrite,
}: {
  initial: TeamMemberRow[];
  services: ServiceOption[];
  canWrite: boolean;
}) {
  const [team, setTeam] = useState(initial);
  const [selected, setSelected] = useState<TeamMemberDetail | null>(null);
  const [editing, setEditing] = useState<TeamMemberDetail | "new" | null>(null);
  const [scheduleFor, setScheduleFor] = useState<TeamMemberDetail | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const response = await fetch("/api/v1/admin/team");
    if (!response.ok) return;
    const body = (await response.json()) as { team: TeamMemberRow[] };
    setTeam(body.team);
  }, []);

  async function openDetail(member: TeamMemberRow) {
    const response = await fetch(`/api/v1/admin/team/${member.id}`);
    if (!response.ok) return;
    const body = (await response.json()) as { member: TeamMemberDetail };
    setSelected(body.member);
  }

  async function toggleActive(member: TeamMemberRow) {
    const next = !member.isActive;
    if (
      !window.confirm(
        next
          ? `Reativar ${member.name}? A conta volta a ter acesso ao sistema.`
          : `Desativar ${member.name}? A conta será bloqueada e as sessões encerradas.`,
      )
    ) {
      return;
    }

    setBusyId(member.id);
    setFeedback(null);
    try {
      const response = await fetch(`/api/v1/admin/team/${member.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: next }),
      });
      const body = (await response.json()) as { message?: string } & ApiError;

      if (!response.ok) {
        setFeedback(body.error?.message ?? "Não foi possível alterar o status.");
        return;
      }

      setFeedback(body.message ?? "Status atualizado.");
      await reload();
    } finally {
      setBusyId(null);
    }
  }

  const activeCount = team.filter((member) => member.isActive).length;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-eyebrow">Pessoas</p>
          <h1 className="mt-1.5 font-display text-3xl text-cream-50">
            Equipe e profissionais
          </h1>
          <p className="mt-1 text-sm text-ink-400">
            {activeCount} de {team.length} ativo(s) · cada funcionário tem login próprio
          </p>
        </div>

        {canWrite ? (
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            Novo funcionário
          </Button>
        ) : null}
      </div>

      {feedback ? (
        <div className="mt-4">
          <Alert variant="info">{feedback}</Alert>
        </div>
      ) : null}

      <Card className="mt-6 overflow-hidden">
        {team.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-ink-400">
            Nenhum profissional cadastrado ainda.
          </p>
        ) : (
          <ul className="divide-y divide-ink-800">
            {team.map((member) => (
              <li
                key={member.id}
                className={cn(
                  "flex flex-wrap items-center gap-4 px-4 py-3.5",
                  !member.isActive && "opacity-60",
                )}
              >
                <span
                  className="grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold text-ink-950"
                  style={{ backgroundColor: member.color }}
                  aria-hidden
                >
                  {initials(member.name)}
                </span>

                <button
                  type="button"
                  onClick={() => void openDetail(member)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium text-cream-100">
                      {member.name}
                    </p>
                    <span className="rounded-full border border-ink-600 px-2 py-0.5 text-[0.625rem] uppercase tracking-wide text-ink-300">
                      {member.roleLabel}
                    </span>
                    {!member.hasAccount ? (
                      <span className="rounded-full border border-brass-500/40 px-2 py-0.5 text-[0.625rem] uppercase tracking-wide text-brass-300">
                        Sem acesso
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-ink-400">
                    {member.specialty ? `${member.specialty} · ` : ""}
                    {member.email ?? "Sem e-mail cadastrado"}
                    {" · "}
                    {member.servicesCount} serviço(s)
                  </p>
                </button>

                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.6875rem]",
                      member.isActive
                        ? "bg-[var(--color-status-confirmed)]/15 text-[var(--color-status-confirmed)]"
                        : "bg-ink-800 text-ink-400",
                    )}
                  >
                    {member.isActive ? (
                      <CheckCircle2 className="size-3" aria-hidden />
                    ) : (
                      <XCircle className="size-3" aria-hidden />
                    )}
                    {member.isActive ? "Ativo" : "Inativo"}
                  </span>

                  {canWrite ? (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void openDetail(member)}
                      >
                        <Pencil aria-hidden />
                        Editar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busyId === member.id}
                        onClick={() => void toggleActive(member)}
                      >
                        {busyId === member.id ? (
                          <Loader2 className="animate-spin" aria-hidden />
                        ) : null}
                        {member.isActive ? "Desativar" : "Reativar"}
                      </Button>
                    </>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {selected ? (
        <MemberDetailModal
          member={selected}
          canWrite={canWrite}
          onClose={() => setSelected(null)}
          onEdit={() => {
            setEditing(selected);
            setSelected(null);
          }}
          onSchedule={() => {
            setScheduleFor(selected);
            setSelected(null);
          }}
        />
      ) : null}

      {editing ? (
        <MemberFormModal
          member={editing === "new" ? null : editing}
          services={services}
          onClose={() => setEditing(null)}
          onSaved={async (message, password) => {
            setEditing(null);
            setFeedback(message);
            if (password) setTemporaryPassword(password);
            await reload();
          }}
        />
      ) : null}

      {scheduleFor ? (
        <ScheduleModal
          professionalId={scheduleFor.id}
          name={scheduleFor.displayName}
          onClose={() => setScheduleFor(null)}
          onSaved={async (message) => {
            setScheduleFor(null);
            setFeedback(message);
          }}
        />
      ) : null}

      {temporaryPassword ? (
        <TemporaryPasswordModal
          password={temporaryPassword}
          onClose={() => setTemporaryPassword(null)}
        />
      ) : null}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function MemberDetailModal({
  member,
  canWrite,
  onClose,
  onEdit,
  onSchedule,
}: {
  member: TeamMemberDetail;
  canWrite: boolean;
  onClose: () => void;
  onEdit: () => void;
  onSchedule: () => void;
}) {
  return (
    <Modal
      open
      onOpenChange={onClose}
      title={member.name}
      description={`${member.roleLabel}${member.isActive ? "" : " · conta inativa"}`}
      size="lg"
      footer={
        canWrite ? (
          <>
            <Button variant="secondary" onClick={onSchedule}>
              <CalendarDays aria-hidden />
              Horários
            </Button>
            <Button onClick={onEdit}>
              <Pencil aria-hidden />
              Editar cadastro
            </Button>
          </>
        ) : null
      }
    >
      <div className="space-y-5">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <Info label="E-mail de acesso" value={member.email ?? "Sem conta de acesso"} />
          <Info label="Telefone" value={member.phone ?? "—"} />
          <Info label="CPF" value={member.cpf ?? "—"} />
          <Info
            label="Admissão"
            value={
              member.hireDate
                ? member.hireDate.split("-").reverse().join("/")
                : "—"
            }
          />
          <Info label="Especialidade" value={member.specialty ?? "—"} />
          <Info
            label="Último acesso"
            value={
              member.lastLoginAt
                ? new Date(member.lastLoginAt).toLocaleString("pt-BR")
                : "Nunca acessou"
            }
          />
          <Info
            label="Agendamento online"
            value={member.acceptsOnlineBooking ? "Disponível" : "Oculto"}
          />
          <Info
            label="Comissão (preparação)"
            value={`${(member.commissionPercentBps / 100).toFixed(2)}%`}
          />
        </dl>

        {member.bio ? (
          <div>
            <p className="text-xs text-ink-500">Apresentação</p>
            <p className="mt-1 rounded-md bg-ink-800 px-3 py-2 text-sm text-ink-200">
              {member.bio}
            </p>
          </div>
        ) : null}

        <div>
          <h3 className="flex items-center gap-2 text-sm font-medium text-cream-100">
            <ShieldCheck className="size-4 text-brass-400" aria-hidden />
            Escala de trabalho
          </h3>
          <ul className="mt-2 divide-y divide-ink-800 rounded-md border border-ink-700">
            {member.hours.map((hour) => (
              <li
                key={hour.weekday}
                className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
              >
                <span className="text-ink-200">{WEEKDAYS[hour.weekday]}</span>
                <span
                  className={cn(
                    "font-mono text-xs",
                    hour.isOpen ? "text-cream-100" : "text-ink-500",
                  )}
                >
                  {hour.isOpen ? `${hour.openTime}–${hour.closeTime}` : "Folga"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Modal>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd className="break-words text-cream-100">{value}</dd>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function MemberFormModal({
  member,
  services,
  onClose,
  onSaved,
}: {
  member: TeamMemberDetail | null;
  services: ServiceOption[];
  onClose: () => void;
  onSaved: (message: string, temporaryPassword: string | null) => Promise<void>;
}) {
  const isEdit = Boolean(member);

  const [name, setName] = useState(member?.name ?? "");
  const [email, setEmail] = useState(member?.email ?? "");
  const [phone, setPhone] = useState(member?.phone ?? "");
  const [cpf, setCpf] = useState(member?.cpf?.includes("*") ? "" : (member?.cpf ?? ""));
  const [role, setRole] = useState<string>(member?.roles[0] ?? "BARBER");
  const [specialty, setSpecialty] = useState(member?.specialty ?? "");
  const [hireDate, setHireDate] = useState(member?.hireDate ?? "");
  const [address, setAddress] = useState(member?.address ?? "");
  const [bio, setBio] = useState(member?.bio ?? "");
  const [isActive, setIsActive] = useState(member?.isActive ?? true);
  const [acceptsOnlineBooking, setAcceptsOnlineBooking] = useState(
    member?.acceptsOnlineBooking ?? true,
  );
  const [commission, setCommission] = useState(
    member ? (member.commissionPercentBps / 100).toString() : "0",
  );
  const [serviceIds, setServiceIds] = useState<string[]>(member?.serviceIds ?? []);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  function toggleService(serviceId: string) {
    setServiceIds((current) =>
      current.includes(serviceId)
        ? current.filter((id) => id !== serviceId)
        : [...current, serviceId],
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const commissionBps = Math.round((Number(commission) || 0) * 100);

    const payload = {
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim() || null,
      cpf: cpf.trim() || null,
      role,
      specialty: specialty.trim() || null,
      hireDate: hireDate || null,
      address: address.trim() || null,
      bio: bio.trim() || null,
      isActive,
      acceptsOnlineBooking,
      commissionPercentBps: Math.min(Math.max(commissionBps, 0), 10_000),
      serviceIds,
    };

    setBusy(true);
    try {
      const response = await fetch(
        isEdit ? `/api/v1/admin/team/${member!.id}` : "/api/v1/admin/team",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      const body = (await response.json()) as {
        message?: string;
        temporaryPassword?: string | null;
      } & ApiError;

      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível salvar.");
        if (body.error?.fieldErrors) setFieldErrors(body.error.fieldErrors);
        return;
      }

      await onSaved(
        isEdit ? "Funcionário atualizado." : "Funcionário cadastrado.",
        body.temporaryPassword ?? null,
      );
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
      title={isEdit ? "Editar funcionário" : "Novo funcionário"}
      description={
        isEdit
          ? "Alterações de perfil valem no próximo acesso do funcionário."
          : "A conta é criada com senha temporária e troca obrigatória no primeiro acesso."
      }
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" form="team-form" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Salvar
          </Button>
        </>
      }
    >
      <form id="team-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? <Alert variant="error">{error}</Alert> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Nome completo" htmlFor="t-name" error={fieldErrors.name?.[0]}>
            <Input
              id="t-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </FormField>

          <FormField
            label="Perfil de acesso"
            htmlFor="t-role"
            error={fieldErrors.role?.[0]}
            hint="Define o que o funcionário pode fazer."
          >
            <Select
              id="t-role"
              value={role}
              onChange={(event) => setRole(event.target.value)}
            >
              {ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="E-mail (login)" htmlFor="t-email" error={fieldErrors.email?.[0]}>
            <Input
              id="t-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </FormField>

          <FormField label="Telefone" htmlFor="t-phone" error={fieldErrors.phone?.[0]}>
            <Input
              id="t-phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="(71) 99999-0000"
            />
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="CPF"
            htmlFor="t-cpf"
            error={fieldErrors.cpf?.[0]}
            hint="Opcional. Usado apenas para controle interno."
          >
            <Input
              id="t-cpf"
              value={cpf}
              onChange={(event) => setCpf(event.target.value)}
              placeholder={member?.cpf?.includes("*") ? `Atual: ${member.cpf}` : "000.000.000-00"}
            />
          </FormField>

          <FormField
            label="Data de admissão"
            htmlFor="t-hire"
            error={fieldErrors.hireDate?.[0]}
          >
            <Input
              id="t-hire"
              type="date"
              value={hireDate}
              onChange={(event) => setHireDate(event.target.value)}
            />
          </FormField>
        </div>

        <FormField
          label="Especialidade"
          htmlFor="t-specialty"
          error={fieldErrors.specialty?.[0]}
          hint="Ex.: degradê, barba, coloração."
        >
          <Input
            id="t-specialty"
            value={specialty}
            onChange={(event) => setSpecialty(event.target.value)}
          />
        </FormField>

        <FormField label="Endereço" htmlFor="t-address" error={fieldErrors.address?.[0]}>
          <Input
            id="t-address"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
        </FormField>

        <FormField label="Apresentação" htmlFor="t-bio" error={fieldErrors.bio?.[0]}>
          <Textarea
            id="t-bio"
            rows={2}
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            maxLength={2000}
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Comissão (%)"
            htmlFor="t-commission"
            error={fieldErrors.commissionPercentBps?.[0]}
            hint="Preparação para o módulo de comissões. Ainda não gera pagamento."
          >
            <Input
              id="t-commission"
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={commission}
              onChange={(event) => setCommission(event.target.value)}
            />
          </FormField>

          <div className="space-y-3 pt-1">
            <Switch
              id="t-online"
              checked={acceptsOnlineBooking}
              onChange={setAcceptsOnlineBooking}
              label="Aceita agendamento online"
              description="Aparece como opção para o cliente."
            />
            {isEdit ? (
              <Switch
                id="t-active"
                checked={isActive}
                onChange={setIsActive}
                label="Conta ativa"
                description="Desativar bloqueia o acesso e encerra as sessões."
              />
            ) : null}
          </div>
        </div>

        <div>
          <p className="text-sm font-medium text-ink-100">Serviços que realiza</p>
          <p className="mt-0.5 text-xs text-ink-400">
            O cliente só encontra este profissional nos serviços marcados.
          </p>

          <div className="mt-2 max-h-52 overflow-y-auto rounded-md border border-ink-700">
            {services.length === 0 ? (
              <p className="px-3 py-4 text-sm text-ink-400">
                Nenhum serviço cadastrado.
              </p>
            ) : (
              <ul className="divide-y divide-ink-800">
                {services.map((service) => (
                  <li key={service.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-ink-800">
                      <input
                        type="checkbox"
                        checked={serviceIds.includes(service.id)}
                        onChange={() => toggleService(service.id)}
                        className="size-4 accent-[var(--color-brass-500)]"
                      />
                      <span className="text-cream-100">{service.name}</span>
                      {!service.isActive ? (
                        <span className="text-[0.625rem] uppercase tracking-wide text-ink-500">
                          inativo
                        </span>
                      ) : null}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

type HourRow = {
  weekday: number;
  isOpen: boolean;
  openTime: string;
  closeTime: string;
  breakStart: string | null;
  breakEnd: string | null;
};

function ScheduleModal({
  professionalId,
  name,
  onClose,
  onSaved,
}: {
  professionalId: string;
  name: string;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const [hours, setHours] = useState<HourRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const response = await fetch(
        `/api/v1/admin/hours?professionalId=${professionalId}`,
      );
      if (!response.ok) return;
      const body = (await response.json()) as { hours: HourRow[] };
      if (!cancelled) setHours(body.hours);
    })();
    return () => {
      cancelled = true;
    };
  }, [professionalId]);

  function update(weekday: number, patch: Partial<HourRow>) {
    setHours((current) =>
      (current ?? []).map((hour) =>
        hour.weekday === weekday ? { ...hour, ...patch } : hour,
      ),
    );
  }

  async function save() {
    if (!hours) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/admin/hours", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ professionalId, hours }),
      });
      const body = (await response.json()) as { message?: string } & ApiError;

      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível salvar os horários.");
        return;
      }

      await onSaved("Horários atualizados.");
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
      title={`Horários de ${name}`}
      description="Defina os dias e horários em que este profissional atende."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button onClick={() => void save()} disabled={busy || !hours}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Salvar horários
          </Button>
        </>
      }
    >
      {error ? (
        <div className="mb-3">
          <Alert variant="error">{error}</Alert>
        </div>
      ) : null}

      {!hours ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-ink-400">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Carregando…
        </div>
      ) : (
        <ul className="space-y-2">
          {hours.map((hour) => (
            <li
              key={hour.weekday}
              className="grid grid-cols-[7rem_auto_1fr_1fr] items-center gap-2 rounded-md border border-ink-700 px-3 py-2"
            >
              <span className="text-sm text-ink-200">{WEEKDAYS[hour.weekday]}</span>

              <input
                type="checkbox"
                checked={hour.isOpen}
                onChange={(event) =>
                  update(hour.weekday, { isOpen: event.target.checked })
                }
                aria-label={`Abrir ${WEEKDAYS[hour.weekday]}`}
                className="size-4 accent-[var(--color-brass-500)]"
              />

              <Input
                type="time"
                value={hour.openTime}
                disabled={!hour.isOpen}
                onChange={(event) =>
                  update(hour.weekday, { openTime: event.target.value })
                }
                aria-label={`Abertura ${WEEKDAYS[hour.weekday]}`}
              />
              <Input
                type="time"
                value={hour.closeTime}
                disabled={!hour.isOpen}
                onChange={(event) =>
                  update(hour.weekday, { closeTime: event.target.value })
                }
                aria-label={`Fechamento ${WEEKDAYS[hour.weekday]}`}
              />
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function TemporaryPasswordModal({
  password,
  onClose,
}: {
  password: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={onClose}
      title="Senha temporária"
      description="Repasse ao funcionário. Ela não será exibida novamente."
      size="sm"
      footer={
        <Button onClick={onClose}>Já anotei</Button>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <KeyRound className="size-4 shrink-0 text-brass-400" aria-hidden />
          <code className="min-w-0 flex-1 truncate rounded-md border border-ink-700 bg-ink-950 px-3 py-2 font-mono text-sm text-cream-50">
            {password}
          </code>
          <Button size="icon" variant="secondary" onClick={() => void copy()} aria-label="Copiar senha">
            {copied ? <CheckCircle2 aria-hidden /> : <Copy aria-hidden />}
          </Button>
        </div>
        <Alert variant="info">
          No primeiro acesso, o sistema exige a troca desta senha.
        </Alert>
      </div>
    </Modal>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
