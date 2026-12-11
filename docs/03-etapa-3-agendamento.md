# Etapa 3 — Agendamento (concluída)

Data: 2026-12-09
Depende de: Etapa 2 (Fundação)

---

## O que foi implementado

### Catálogo público
- Landing com serviços reais (somente ativos e não excluídos), agrupados por categoria.
- Preço, duração e profissionais habilitados por serviço.
- `GET /api/v1/catalog` — usado pela UI e por integrações.
- Inativar um serviço remove-o da vitrine **sem afetar o histórico**: `appointment_items`
  guarda snapshot de nome e preço.

### Motor de disponibilidade (`src/domain/availability.ts`)
Função **pura**, sem banco e sem HTTP. Roda idêntica no servidor e no cliente.

Regras aplicadas, nesta ordem:
1. Dia da semana precisa estar aberto (com precedência da exceção do profissional).
2. O slot precisa caber inteiro na janela de funcionamento.
3. O intervalo ocupado (com buffers) não pode colidir com agendamentos ativos ou bloqueios.
4. O início respeita a antecedência mínima.
5. Os slots são alinhados à granularidade a partir da abertura.

Detalhes que só aparecem em uso real e foram tratados:
- Intervalos **semiabertos** `[início, fim)`: um atendimento que termina 10:30 libera 10:30.
- Pausa (almoço) inválida é **ignorada** em vez de bloquear o dia inteiro.
- O buffer de preparação **não pode começar antes da abertura** da barbearia.
- O buffer final não pode ultrapassar o fechamento.

### Modelagem: buffers e intervalo ocupado
Adicionados a `appointments`:
- `buffer_before_min`, `buffer_after_min` (snapshot do serviço)
- `occupied_start`, `occupied_end`

A constraint anti-overbooking passou a usar `tstzrange(occupied_start, occupied_end)`.
Colunas materializadas porque o PostgreSQL exige expressão **imutável** em `EXCLUDE`.

Migration escrita à mão para ser segura em tabela não vazia:
adiciona nullable → backfill → `SET NOT NULL` → troca a constraint.

### Criação de agendamento
`POST /api/v1/appointments` com:
1. Validação Zod (instante ISO **com offset obrigatório**).
2. Rejeição de data no passado.
3. Validação de disponibilidade fora da transação (falha rápida).
4. Transação com `SELECT … FOR UPDATE` no profissional.
5. **Revalidação dentro da transação**, com o lock adquirido.
6. Insert do agendamento + item + histórico de status + auditoria.
7. Constraint `EXCLUDE` como última linha de defesa.

Dois agendamentos simultâneos no mesmo slot: **um vence, os outros recebem 409**.

### Máquina de estados
```
PENDING ──► CONFIRMED ──► IN_PROGRESS ──► COMPLETED
   │            │              │
   └──► CANCELED / NO_SHOW ◄───┘
   └──► RESCHEDULED (gera novo agendamento)
```
Transições guardadas com `WHERE status IN (...)`. Repetir a ação retorna **409**
em vez de duplicar efeito — idempotência comprovada em teste.

### Cancelamento e reagendamento
- Cliente respeita `cancel_min_hours` / `reschedule_min_hours`.
- Staff pode sobrepor, com motivo obrigatório registrado.
- **Reagendar não edita o registro antigo**: ele vira `RESCHEDULED` e um novo é
  criado com `rescheduled_from_id`. O histórico fica íntegro e auditável.
- Horário cancelado volta automaticamente a ficar disponível (testado).

### Interface
- **Wizard de agendamento** em 4 passos (serviço → profissional → data/hora → confirmação),
  com indicador de progresso, seletor de dias com vagas e agrupamento de horários.
- **Área do cliente**: próximos agendamentos, histórico, cancelar e reagendar.
- **Agenda do profissional**: navegação por dia, separação entre ativos e finalizados,
  previsão de faturamento, botões contextuais por status.
- **Dashboard**: atendimentos do dia, faturamento do dia e do mês, alertas de estoque,
  próximo cliente.

---

## Bug crítico encontrado e corrigido

### Deslocamento de 3 horas nos horários gravados

**Sintoma:** o agendamento ofertado como 13:45 era gravado como 16:45.

**Causa:** a sessão do PostgreSQL herdava o fuso do sistema operacional (`America/Sao_Paulo`). O driver enviava o instante como texto sem offset, o banco
interpretava como hora local e gravava **+3h**. Na leitura o driver compensava,
escondendo o erro na aplicação — mas qualquer SQL direto (agenda por dia,
faturamento, relatórios) veria o horário errado. O bug ficaria invisível até o
primeiro relatório financeiro divergir.

**Diagnóstico:** comparação entre o `Date` enviado e o valor lido via
`starts_at AT TIME ZONE 'UTC'` no banco. Prisma e SQL concordavam na leitura,
mas discordavam do valor armazenado.

**Correção:** `options: "-c timezone=UTC"` no `PrismaPg` — a sessão sempre em UTC.
A conversão para `America/Bahia` acontece só na apresentação.

**Regressão:** `tests/integration/timezone-integrity.test.ts` (3 testes) falha se
alguém remover essa opção. Inclui o caso de virada de dia (23:30 Bahia = 02:30 UTC
do dia seguinte, que deve continuar sendo contado no dia anterior).

### Outros ajustes de robustez
- Contrato passou a **exigir offset explícito** no instante ISO. Datas sem fuso são
  ambíguas: o resultado depende do fuso do runtime (UTC na Vercel).
- `_home` era variável reservada do PowerShell nos scripts de teste — renomeada.
- `Invoke-RestMethod` materializa datas como `Kind=Local` e `ConvertTo-Json` descarta
  o offset; os testes passaram a ler a string crua do JSON.

### Leitura dentro da transação (bug de design)

`assertSlotIsBookable` usava o cliente global `prisma` mesmo quando chamada de dentro
da transação. Consequência: a revalidação enxergava um snapshot **fora** do lock, e o
`SELECT … FOR UPDATE` não protegia a checagem.

Corrigido: as funções de leitura recebem um `DbClient` (aceita `prisma` ou `tx`).
Dentro da transação, tudo usa `tx`. A integridade não dependia disso (a constraint
`EXCLUDE` já garantia), mas o lock estava sendo decorativo.

### Aviso de depreciação do driver `pg`

Sintoma: `Calling client.query() when the client is already executing a query is
deprecated` nos logs.

Investigação em camadas: não estava no meu código (isolado com `tsx`), aparecia
apenas no runtime empacotado do Next, na primeira transação da instância.

Causa: `pg` 8.17+ passou a emitir esse aviso quando o `@prisma/adapter-pg` executa
`BEGIN` logo após `client.connect()` na abertura da transação — uso sequencial válido,
mas sinalizado pela lib.

Correção: `pg` fixado em **8.16.3** (última versão sem o aviso). Validado com build de
produção: log limpo e concorrência passando.

---

## Resultados dos testes

| Suíte | Testes | Resultado |
|---|---|---|
| Unitários — disponibilidade | 30 | ✅ |
| Unitários — dinheiro | 11 | ✅ |
| Unitários — fuso horário | 14 | ✅ |
| Unitários — RBAC | 9 | ✅ |
| Integração — concorrência e constraints | 9 | ✅ |
| Integração — integridade de fuso | 3 | ✅ |
| **Total automatizado** | **76** | **✅** |
| Fluxo HTTP de agendamento | 24 | ✅ |
| Concorrência real (8 clientes simultâneos, dev) | 1 | ✅ |
| Concorrência real (8 clientes simultâneos, **produção**) | 1 | ✅ |

### Prova de concorrência (via HTTP, com sessões distintas)

```
8 clientes autenticados disputando o mesmo slot
Status retornados: 201, 409, 409, 409, 409, 409, 409, 409

Criados (201):    1
Conflitos (409):  7
Agendamentos ativos no banco: 1
Horário gravado: 13:15 (America/Bahia) — igual ao ofertado
```

### Teste no banco (vitest, PostgreSQL real)
Dez `INSERT` simultâneos no mesmo slot → exatamente 1 sucesso e 9 violações da
constraint `appointments_no_overlap`.

---

## Arquivos criados

**Domínio**
- `src/domain/availability.ts` — motor de slots (puro)
- `src/lib/format.ts` — formatação de datas, moeda e duração

**Serviços**
- `src/server/services/availability-service.ts`
- `src/server/services/appointment-service.ts`
- `src/server/services/catalog-service.ts`
- `src/lib/validations/appointments.ts`

**API**
- `src/app/api/v1/catalog/route.ts`
- `src/app/api/v1/availability/route.ts`
- `src/app/api/v1/availability/dates/route.ts`
- `src/app/api/v1/appointments/route.ts`
- `src/app/api/v1/appointments/[id]/route.ts`
- `src/app/api/v1/admin/appointments/route.ts`
- `src/app/api/v1/admin/appointments/[id]/transition/route.ts`
- `src/app/api/v1/admin/blocks/route.ts`

**Interface**
- `src/components/booking/booking-wizard.tsx`
- `src/components/booking/appointment-card.tsx`
- `src/components/staff/agenda-card.tsx`
- `src/components/public/service-catalog.tsx`
- `src/components/ui/badge.tsx`
- `src/app/(public)/agendar/page.tsx`
- `src/app/(client)/minha-conta/page.tsx` (reescrita)
- `src/app/(staff)/painel/agenda/page.tsx`
- `src/app/(staff)/painel/page.tsx` (reescrita)
- `src/app/page.tsx` (catálogo real)

**Banco**
- `prisma/schema.prisma` (buffers e intervalo ocupado)
- `prisma/migrations/20261209140935_appointment_occupancy/migration.sql`

**Testes**
- `tests/unit/availability.test.ts`
- `tests/integration/timezone-integrity.test.ts`
- `scripts/test-booking-flow.ps1`
- `scripts/test-concurrency.ps1`
- `scripts/test-concurrency-prod.ps1`

**Modificados**
- `src/server/db/client.ts` — **correção do fuso da sessão PostgreSQL**
- `src/lib/errors.ts` — códigos de erro de agenda
- `src/domain/permissions.ts` — alias `can`
- `src/app/api/v1/health/route.ts` — consulta tipada em vez de SQL bruto
- `package.json` — `pg` fixado em 8.16.3

---

## Pendências conhecidas

- **Criação manual de agendamento pela agenda**: a API (`POST /api/v1/admin/appointments`)
  existe e está testada, mas o formulário na UI ainda não foi construído. Previsto na Etapa 4.
- **Reagendamento pela UI**: atualmente navega para o fluxo de agendamento. O fluxo
  dedicado (com seleção da nova data mantendo o agendamento atual) vem na Etapa 4.
- **Bloqueio de horários pela UI**: API pronta (`POST /api/v1/admin/blocks`), tela na Etapa 4.
- **Visão semanal e mensal** da agenda: entregue apenas a visão diária; semanal/mensal na Etapa 4.
- E-mail de confirmação do agendamento: depende do provedor da Etapa 8.

---

## Próxima etapa (4) — Gestão profissional

1. Dashboard operacional completo (serviços mais agendados, pendências).
2. CRUD de serviços com configuração de consumo de estoque.
3. Gestão de clientes com histórico.
4. Criação manual de agendamento pela agenda.
5. Reagendamento dedicado e bloqueio de horários na UI.
6. Visões semanal e mensal da agenda.
7. Configuração de horários de funcionamento.

Critério de aceite: o proprietário consegue operar um dia inteiro sem tocar no banco.
