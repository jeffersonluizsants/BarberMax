# BarberMax — Arquitetura, Modelagem e Plano de Desenvolvimento

> Documento de planejamento (Etapa 1). Nenhuma linha de código de aplicação foi escrita ainda.
> Versão: 1.0 — base para as Etapas 2 a 8.

---

## 1. Arquitetura recomendada

### 1.1 Visão geral

Aplicação **fullstack única** em Next.js (App Router), implantada na Vercel, com PostgreSQL gerenciado.

```
┌──────────────────────────────────────────────────────────────────┐
│ NAVEGADOR (React 19 + Tailwind)                                  │
│  Área pública · Área do cliente · Painel profissional · Admin     │
└───────────────┬──────────────────────────────────────────────────┘
                │ HTTPS (cookie httpOnly)
┌───────────────▼──────────────────────────────────────────────────┐
│ VERCEL (Node.js runtime, região gru1)                            │
│                                                                  │
│  app/(public)      → RSC: catálogo, SEO, página institucional     │
│  app/(auth)        → login, cadastro, recuperação de senha       │
│  app/(client)      → área do cliente (RSC + ilhas cliente)        │
│  app/(staff)       → painel profissional                          │
│  app/(admin)       → painel master                                │
│                                                                  │
│  app/api/v1/**     → Route Handlers = Vercel Functions            │
│      camada fina: parse (zod) → authz → service → resposta        │
│                                                                  │
│  src/server/services/**   → casos de uso (regras de negócio)      │
│  src/domain/**            → regras puras (agenda, dinheiro, RBAC) │
│  src/server/db/**         → Prisma Client + transações            │
└───────────────┬──────────────────────────────────────────────────┘
                │ pooled connection (pg + @prisma/adapter-pg)
┌───────────────▼──────────────────────────────────────────────────┐
│ POSTGRESQL 17+ gerenciado                                        │
│  integridade relacional · constraints · EXCLUDE anti-overbooking  │
│  transações ACID · backups automáticos                            │
│                                                                  │
│  Serviços externos: e-mail transacional (reset de senha),         │
│  storage de imagens (Vercel Blob) — ambos opcionais em dev        │
└──────────────────────────────────────────────────────────────────┘
```

### 1.2 Por que Next.js e não React SPA + Express separado

O requisito pede três coisas: front-end React, back-end Node.js e APIs em Vercel Functions.
Next.js entrega as três em **um único deploy**, sem CORS, sem duplicação de contratos e sem
dois projetos para versionar:

| Requisito | Como é atendido |
|---|---|
| Front-end React | React 19 + App Router (Server Components + Client Components) |
| Back-end Node.js | Runtime Node.js nas Route Handlers e Server Components |
| Vercel Functions | Cada `route.ts` vira uma Function na Vercel |
| Hospedagem Vercel | `next build` nativo, zero configuração |
| Versionamento GitHub | Um repositório, um pipeline |

Um Express separado exigiria CORS, autenticação em dois lugares, dois deploys e um cliente HTTP
intermediário — mais superfície de erro para o mesmo resultado.

**Custo consciente:** acoplamento ao modelo da Vercel. Mitigação: a camada `src/server/services/**`
não conhece HTTP nem Next; a aplicação pode ser movida para um servidor Node tradicional com
poucas alterações.

### 1.3 Camadas (regra de dependência unidirecional)

```
app/ + components/   (apresentação)      → pode importar application
server/services/     (casos de uso)      → pode importar domain, db, infra
domain/              (regras puras)      → NÃO importa nada de infraestrutura
server/db            (Prisma)            → importa só o client gerado
lib/                 (utils, erros, zod) → sem dependências de negócio
```

Regras objetivas:
- Nenhum componente de React fala direto com o Prisma.
- Nenhuma regra de negócio dentro de `route.ts` — o handler só valida, autoriza e delega.
- Nenhuma decisão de preço/disponibilidade calculada apenas no cliente. O cliente **exibe**;
  o servidor **recalcula e decide**.

### 1.4 Decisões transversais

| Tema | Decisão | Justificativa |
|---|---|---|
| Dinheiro | `Int` em centavos (`priceCents`) | Elimina erro de ponto flutuante; soma exata em SQL |
| Datas | `timestamptz` em UTC no banco + `@date-fns/tz` com `America/Bahia` | Instante único no banco, dia comercial correto na tela |
| Dia comercial | coluna derivada `service_date` (`date`) | Índice rápido para agenda diária e relatórios sem `AT TIME ZONE` em toda query |
| Fuso | `business_settings.timezone = 'America/Bahia'` | Configurável sem recompilar |
| Validação | Zod nos dois lados, schema único compartilhado | Contrato idêntico cliente/servidor |
| Erros | envelope `{ error: { code, message, fieldErrors? } }` + `AppError` tipado | UI trata por `code`, não por string |
| Auditoria | escrita na **mesma transação** da mutação | Sem log órfão nem mutação sem log |
| Upload de imagem | URL em `Vercel Blob` (ou URL externa) | Serverless não tem disco persistente |
| Segredos | apenas em env vars da Vercel; `.env*` no `.gitignore` | Nada sensível no repositório |

---

## 2. Tecnologias e banco de dados

### 2.1 Stack (versões fixadas, sem `^` em produção)

| Camada | Escolha | Versão |
|---|---|---|
| Framework | Next.js (App Router, Turbopack) | 16.5.x |
| UI | React / React DOM | 19.3.x |
| Linguagem | TypeScript `strict` | 5.9 / 7.x |
| Estilo | Tailwind CSS | 4.x |
| Componentes | próprios + Radix UI para primitivas acessíveis (dialog, select, popover, tabs) | — |
| Ícones | lucide-react | — |
| Gráficos | Recharts | 3.x |
| Formulários | react-hook-form + @hookform/resolvers | 7.x |
| Validação | zod | 4.x |
| ORM | Prisma (`prisma-client` generator + `@prisma/adapter-pg`) | 7.10.1 |
| Driver | pg | 8.x |
| Hash de senha | `@node-rs/argon2` (Argon2id) | 2.x |
| Sessão | token opaco + `jose` apenas para assinatura de artefatos auxiliares | — |
| Datas | date-fns + @date-fns/tz | 4.x |
| Testes | Vitest + Playwright | 5.x / 1.6x |

**Atenção operacional:** `npm view prisma version` aponta hoje para `8.0.0-rc.42`. Instalar
`prisma@latest` traria um release candidate. Por isso as versões serão **fixadas explicitamente**
(`prisma@7.10.1`, `@prisma/client@7.10.1`).

### 2.2 Banco: PostgreSQL

Escolhido por quatro razões que são requisitos, não preferências:

1. **Transações ACID reais** — conclusão de atendimento mexe em agenda, caixa, estoque e auditoria
   ao mesmo tempo. Precisa de rollback conjunto.
2. **Constraints no banco** — a regra "não permitir dois agendamentos simultâneos" não pode
   depender de `if` em JavaScript. PostgreSQL tem `EXCLUDE USING gist`, que torna o overbooking
   fisicamente impossível, mesmo com duas requisições no mesmo milissegundo.
3. **Tipos corretos** — `timestamptz`, `date`, `numeric`, `jsonb` para diffs de auditoria.
4. **Compatibilidade Vercel** — Neon, Supabase, Prisma Postgres e Vercel Postgres são todos
   PostgreSQL; a troca de provedor é só mudar `DATABASE_URL`.

Provedor sugerido: **Neon** (plano gratuito, branching por PR, pooler incluído) ou
**Prisma Postgres** via Marketplace da Vercel. A escolha final não altera uma linha de código.
Uso duas URLs: `DATABASE_URL` (pooled, runtime) e `DIRECT_URL` (direta, migrations).

### 2.3 Autenticação (implementação própria, não Auth.js)

Decisão: **camada de sessão própria**, porque o sistema precisa de revogação imediata, RBAC fino
e auditoria por requisição — coisas que ficam mais claras sob controle direto.

- Senha: **Argon2id** (`memoryCost 19456 KiB, timeCost 2, parallelism 1`, padrão OWASP).
  Nunca reversível, nunca logada, nunca retornada por API.
- Sessão: token aleatório de 32 bytes (base64url) entregue em cookie
  `__Host-bm_session` — `HttpOnly; Secure; SameSite=Lax; Path=/`. No banco fica apenas o
  **SHA-256 do token** (vazamento do banco não permite sequestrar sessão).
- Expiração absoluta (30 dias) **e** por inatividade (12 h para staff, 7 dias para cliente).
- Rotação de token no login; `sessionVersion` no usuário invalida todas as sessões ao trocar senha,
  desativar conta ou alterar permissões críticas.
- Rate limit de login por e-mail + IP (tabela `login_attempts`), bloqueio progressivo.
- Recuperação de senha: token de 32 bytes, **hash** no banco, 30 min, uso único, invalida sessões.
  Resposta sempre genérica ("se o e-mail existir, enviaremos um link") para não enumerar contas.
- `POST /api/v1/auth/logout` revoga a sessão no banco, não só apaga o cookie.

### 2.4 Autorização (RBAC)

- `roles` (CLIENT, PROFESSIONAL, ADMIN) + `permissions` (código granular) + `role_permissions`.
- `user_roles` é N:N → um profissional poderá também ser admin no futuro sem migração de schema.
- Toda rota declara a permissão exigida:
  `withAuth({ permission: 'appointments:write' }, handler)`.
- Verificação **sempre no servidor**. O `proxy.ts` faz apenas redirect grosseiro para UX; ele não é
  a barreira de segurança.
- Regra dura: **ADMIN é papel de plataforma**. Profissional não concede nem remove ADMIN, nem edita
  `users` de outros papéis além dos próprios clientes.

### 2.5 Anti-overbooking (duas barreiras independentes)

Barreira 1 — transação com lock do profissional:

```ts
await prisma.$transaction(async (tx) => {
  await tx.$queryRaw`SELECT id FROM professionals WHERE id = ${professionalId} FOR UPDATE`;
  // recalcula disponibilidade com os dados atuais
  // valida conflito, grava appointment + histórico + auditoria
});
```

Barreira 2 — constraint no banco (última linha de defesa):

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE appointments
  ADD CONSTRAINT appointments_no_overlap
  EXCLUDE USING gist (
    professional_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  )
  WHERE (status IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS'));
```

Erro `23P01` do PostgreSQL é traduzido para HTTP **409 Conflict** com mensagem amigável.
A constraint é criada em migration SQL manual (`migrate dev --create-only` + edição), pois o
Prisma Schema não expressa `EXCLUDE`.

---

## 3. Os três perfis e suas permissões

### 3.1 Matriz de permissões

| Permissão | Cliente | Profissional | Admin |
|---|:--:|:--:|:--:|
| Ver catálogo público / serviços ativos | ✅ | ✅ | ✅ |
| Criar/editar **própria** conta | ✅ | ✅ | ✅ |
| Ver **próprios** agendamentos | ✅ | ✅ | ✅ |
| Criar agendamento para si | ✅ | ✅ | ✅ |
| Cancelar/reagendar **próprio** agendamento (dentro da política) | ✅ | ✅ | ✅ |
| Criar agendamento para terceiro | ❌ | ✅ | ✅ |
| Ver agenda de qualquer cliente/profissional | ❌ | ✅ | ✅ |
| Confirmar / concluir / no-show / bloquear horário | ❌ | ✅ | ✅ |
| CRUD de serviços, produtos, estoque | ❌ | ✅ | ✅ |
| Lançar receitas/despesas, ver financeiro | ❌ | ✅ | ✅ |
| Ver dashboard operacional | ❌ | ✅ | ✅ |
| Configurar horários e regras da barbearia | ❌ | ✅ | ✅ |
| Gerir usuários e permissões | ❌ | ❌ | ✅ |
| Ver auditoria global, indicadores de plataforma | ❌ | ❌ | ✅ |
| Assumir operação de qualquer módulo (correção) | ❌ | ❌ | ✅ |
| Ver senha ou hash de senha | ❌ | ❌ | ❌ (impossível por design) |

### 3.2 Fronteiras entre profissional e admin

| Ação | Profissional | Admin master |
|---|---|---|
| Editar o próprio perfil | ✅ | ✅ |
| Editar perfil de clientes da barbearia | ✅ (dados operacionais: nome, telefone, obs.) | ✅ |
| Promover alguém a ADMIN | ❌ | ✅ (com step-up de senha) |
| Desativar a própria conta ADMIN | ❌ | ✅ (bloqueado se for o último admin) |
| Editar serviços/preços | ✅ | ✅ |
| Ver log de auditoria | ✅ (só da operação da barbearia) | ✅ (global, incluindo acessos) |
| Alterar dados de um pagamento já conciliado | ✅ (gera lançamento de ajuste) | ✅ (com motivo obrigatório) |

### 3.3 Fluxo de cada perfil

**Cliente**
```
Landing → Serviços → [Agendar] → escolhe serviço → profissional → dia → horário
       → confirma (login/cadastro se necessário) → agendamento PENDING/CONFIRMED
       → "Meus agendamentos": remarcar/cancelar dentro da política → histórico
```

**Profissional**
```
Login → Dashboard (hoje, pendências, caixa, estoque)
      → Agenda (dia/semana/mês) → confirma/chega/conclui/no-show/bloqueia
      → ao concluir: pagamento + baixa de estoque (transação)
      → Serviços · Clientes · Estoque · Financeiro · Configurações
```

**Admin**
```
Login (step-up p/ ações críticas) → Dashboard da plataforma
      → Usuários e permissões · Barbearia · Agendamentos · Financeiro · Estoque
      → Auditoria (filtros por ator, entidade, período) · Saúde do sistema
```

---

## 4. Modelagem inicial do banco

Convenções: PK `uuid` (`gen_random_uuid()`), `created_at`/`updated_at` em todas as tabelas
mutáveis, `snake_case` no banco via `@@map`, soft delete (`deleted_at`) em catálogo,
**nunca** em ledger (movimentações são append-only).

### 4.1 Diagrama (núcleo)

```
users ──1:1── customers        users ──1:1── professionals
  │                                             │
  ├──N:M── roles ──N:M── permissions             │
  ├──1:N── sessions                              │
  └──1:N── password_reset_tokens                 │
                                                 │
service_categories ──1:N── services ──N:M── professionals
                              │                 │
                              │                 │
                     service_product_consumption│
                              │                 │
                              N                 │
                           products             │
                              │                 │
                     ──1:N── stock_movements    │
                                                │
customers ──1:N── appointments ──N:1────────────┘
                      │  │
                      │  ├──1:N── appointment_items
                      │  ├──1:N── appointment_status_history
                      │  └──1:1── payments ──1:1── financial_transactions
                      │                                     │
                      └── (origem de receita)               │
                                              financial_categories
business_settings · business_hours · blocked_times · audit_logs · login_attempts
```

### 4.2 Tabelas

**users** — identidade de acesso
`id` PK · `email` CITEXT UNIQUE · `password_hash` · `name` · `phone` · `status`
(`ACTIVE|INACTIVE|PENDING|SUSPENDED`) · `email_verified_at` · `session_version` int ·
`last_login_at` · `must_change_password` bool · `created_at` · `updated_at` · `deleted_at`
Índices: `UNIQUE(lower(email))`, `(status)`.
Regra: e-mail normalizado em minúsculas na aplicação **e** no banco.

**roles** · **permissions** · **role_permissions** · **user_roles**
`roles(code)` UNIQUE; `permissions(code)` UNIQUE (`appointments:write`, `finance:read`, …);
junções com PK composta, `granted_by`, `granted_at`. Índice em `user_roles(user_id)`.

**sessions** — `id` · `user_id` FK CASCADE · `token_hash` UNIQUE · `expires_at` · `idle_expires_at`
· `ip` · `user_agent` · `revoked_at` · `created_at`. Índice `(user_id, revoked_at)`.

**password_reset_tokens** — `id` · `user_id` · `token_hash` UNIQUE · `expires_at` · `used_at`.
Índice parcial nos não usados.

**customers** — perfil comercial do cliente
`id` · `user_id` UNIQUE NULL (cliente de balcão não tem login) · `name` · `phone` (normalizado
E.164) · `email` · `birth_date` · `notes` (interno) · `lgpd_consent_at` · `anonymized_at` ·
`created_at` · `updated_at`
Índice `UNIQUE(phone)` parcial (quando não anonimizado), `(name)`.

**professionals** — `id` · `user_id` UNIQUE NULL · `display_name` · `bio` · `photo_url` ·
`is_active` · `color` (cor na agenda) · timestamps.
Preparado para vários profissionais desde o dia 1, mesmo com um só cadastrado.

**professionals_services** — `professional_id` + `service_id` PK composta (quem executa o quê).

**service_categories** — `id` · `name` UNIQUE · `is_active`.

**services**
`id` · `name` · `description` · `category_id` FK RESTRICT · `price_cents` int CHECK ≥ 0 ·
`duration_min` int CHECK > 0 · `buffer_before_min` / `buffer_after_min` int default 0 ·
`image_url` · `sort_order` · `is_active` · `auto_consume_stock` bool default false ·
`deleted_at` · timestamps
Índices: `(is_active, sort_order)`, `(category_id)`.
Exclusão **lógica** (`deleted_at`), jamais física: histórico aponta para ele.

**service_product_consumption** — `service_id` · `product_id` · `quantity` `numeric(12,3)` CHECK > 0,
PK composta. Define o que um serviço consome.

**appointments** — o coração do sistema
`id` · `code` (curto, legível, UNIQUE) · `customer_id` FK RESTRICT · `professional_id` FK RESTRICT
· `status` (`PENDING|CONFIRMED|IN_PROGRESS|COMPLETED|CANCELED|NO_SHOW|RESCHEDULED`) ·
`starts_at` timestamptz · `ends_at` timestamptz CHECK `ends_at > starts_at` ·
`service_date` date (derivado, dia local) ·
`duration_min` int (snapshot) · `price_cents` int (snapshot) ·
`notes` · `created_by` FK · `canceled_at` / `canceled_by` / `cancel_reason` ·
`completed_at` · `no_show_at` · `rescheduled_from_id` FK self · `rescheduled_to_id` FK self ·
`created_at` · `updated_at`
Índices: `(professional_id, starts_at)`, `(customer_id, starts_at DESC)`,
`(service_date, status)`, `(status)`. Constraint `EXCLUDE` descrita em 2.5.
**Snapshots** garantem que mudar o preço do catálogo não altera o passado.

**appointment_items** — permite combo de serviços no mesmo horário
`id` · `appointment_id` FK CASCADE · `service_id` FK SET NULL · `name_snapshot` ·
`duration_min` · `price_cents` · `quantity`. Soma dos itens = totais do `appointment`.

**appointment_status_history** — trilha de estados (append-only)
`id` · `appointment_id` · `from_status` · `to_status` · `changed_by` · `reason` · `created_at`.

**payments** — intenção de pagamento do atendimento (1:1)
`id` · `appointment_id` UNIQUE FK · `amount_cents` · `method` (`CASH|PIX|CREDIT|DEBIT|OTHER`) ·
`status` (`PENDING|PAID|REFUNDED|FAILED`) · `paid_at` · `external_ref` · `created_by` · timestamps.

**financial_categories** — `id` · `name` · `type` (`INCOME|EXPENSE`) · `is_system` · `is_active`.
Seed: Serviços, Venda de produtos, Outras receitas / Aluguel, Energia, Água, Internet,
Compra de produtos, Manutenção, Materiais, Outras despesas.

**financial_transactions** — livro-caixa único (receitas **e** despesas)
`id` · `type` (`INCOME|EXPENSE`) · `category_id` · `description` · `amount_cents` CHECK > 0 ·
`status` (`PENDING|PAID|CANCELED`) · `competence_date` date · `due_date` date · `paid_at` ·
`method` · `appointment_id` NULL FK · `payment_id` NULL UNIQUE FK · `created_by` · `canceled_at`,
`cancel_reason` (cancelamento por estorno, nunca `DELETE`) · timestamps
Índices: `(type, status, paid_at)`, `(competence_date)`, `(category_id)`.
**Anti-duplicidade:** `UNIQUE(payment_id)` impede duas receitas para o mesmo pagamento.

> **Decisão explícita:** não existe tabela `expenses` separada. Despesa é
> `financial_transactions` com `type = EXPENSE`. Uma tabela paralela criaria duas fontes de verdade
> para o mesmo valor — exatamente a duplicidade que a regra 10 proíbe. As "categorias financeiras"
> pedidas existem em `financial_categories`.

**products**
`id` · `sku` UNIQUE · `name` · `category` · `description` · `unit` (`UN|ML|G|L|KG`) ·
`current_stock` `numeric(12,3)` CHECK ≥ 0 · `min_stock` · `cost_cents` · `sale_price_cents` NULL ·
`supplier` · `image_url` · `track_stock` bool · `is_active` · `deleted_at` · timestamps.
`current_stock` é **cache** do ledger; conciliação periódica compara com `SUM(stock_movements)`.

**stock_movements** — ledger append-only
`id` · `product_id` FK RESTRICT · `type`
(`PURCHASE_IN|SERVICE_OUT|SALE_OUT|ADJUSTMENT|LOSS|RETURN`) ·
`quantity_delta` `numeric(12,3)` (assinado: +entrada, −saída) · `unit_cost_cents` (snapshot) ·
`reason` · `appointment_id` NULL · `financial_transaction_id` NULL · `created_by` ·
`created_at`
Índices: `(product_id, created_at DESC)`, `(type)`, `(appointment_id)`.
Nunca há `UPDATE` em quantidade nem `DELETE`: correção = movimento compensatório.

**business_settings** — singleton (`id` fixo, CHECK `id = 1`)
`trade_name` · `legal_name` · `document` · `phone` · `whatsapp` · `email` · endereço completo ·
`timezone` default `America/Bahia` · `currency` `BRL` · `slot_granularity_min` 15 ·
`min_lead_time_min` 60 · `max_advance_days` 60 · `cancel_min_hours` 4 ·
`reschedule_min_hours` 4 · `no_show_fee_cents` · `logo_url` · `about_text` · `updated_by`.

**business_hours** — `id` · `professional_id` NULL (NULL = regra geral) · `weekday` 0–6 ·
`is_open` · `open_time` · `close_time` · `break_start` / `break_end` NULL.
UNIQUE `(professional_id, weekday)`; CHECK `close_time > open_time`.

**blocked_times** — `id` · `professional_id` NULL · `starts_at` · `ends_at` (`ends_at > starts_at`) ·
`reason` · `all_day` · `created_by`. Índice `(professional_id, starts_at)`.

**audit_logs** — append-only
`id` bigserial · `actor_user_id` NULL FK SET NULL · `actor_role` · `action`
(`service.update`, `appointment.cancel`, `stock.adjust`, `finance.create`, `user.role_change`, …) ·
`entity` · `entity_id` · `before` jsonb · `after` jsonb · `ip` · `user_agent` · `request_id` ·
`created_at`
Índices: `(entity, entity_id)`, `(actor_user_id, created_at DESC)`, `(created_at DESC)`.
Diferenças em jsonb só com campos alterados, **sem** `password_hash`/tokens.

**login_attempts** — `email` · `ip` · `success` · `created_at`; índice `(email, created_at DESC)`.

### 4.3 Restrições de integridade essenciais

```sql
-- agenda: sem sobreposição por profissional
EXCLUDE USING gist (professional_id WITH =,
                    tstzrange(starts_at, ends_at, '[)') WITH &&)
  WHERE status IN ('PENDING','CONFIRMED','IN_PROGRESS');

-- dinheiro e quantidades nunca negativos onde não faz sentido
CHECK (price_cents >= 0); CHECK (duration_min > 0); CHECK (amount_cents > 0);
CHECK (ends_at > starts_at); CHECK (current_stock >= 0);

-- uma receita por pagamento (anti-duplicidade)
UNIQUE (payment_id) ON financial_transactions WHERE payment_id IS NOT NULL;

-- e-mail de login único e case-insensitive
CREATE UNIQUE INDEX users_email_lower_idx ON users (lower(email));
```

### 4.4 Estratégia de migrations

- Prisma Migrate versionado em `prisma/migrations/**`, commitado no Git.
- Produção: **somente** `prisma migrate deploy` (nunca `migrate dev`).
- Migration inicial customizada para `CREATE EXTENSION btree_gist` + constraint `EXCLUDE`.
- Migrations destrutivas (drop de coluna) só em duas etapas: (1) adicionar/duplicar e migrar
  dados, (2) remover em release seguinte. Nenhum dado histórico é descartado.
- Seed separado em dois scripts: `seed:reference` (permissões, categorias, configurações —
  idempotente, roda em produção) e `seed:demo` (dados de exemplo, **bloqueado** se
  `NODE_ENV=production`).

---

## 5. Fluxo de agendamento

### 5.1 Cálculo de disponibilidade (função pura, `src/domain/availability.ts`)

Entradas: fuso, `business_hours` do profissional, `blocked_times`, agendamentos ativos do dia,
duração do serviço (+ buffers), granularidade do slot, `min_lead_time`, `max_advance_days`, `now`.

```
para cada dia aberto no intervalo permitido:
  para cada slot em [open, close) passo granularidade:
     se slot cruza intervalo de almoço → descarta
     se slot cruza blocked_time → descarta
     se slot < now + min_lead_time → descarta
     se [slot, slot+duração) cruza agendamento ativo → descarta
     senão → disponível
```

A mesma função roda no cliente (exibição) e no servidor (autoridade). Se o horário escolhido
deixou de existir entre a exibição e o clique, o servidor responde **409 `SLOT_UNAVAILABLE`** e a
UI recarrega os horários.

### 5.2 Criação (cliente)

```
POST /api/v1/appointments  { serviceId, professionalId, startsAt, notes? }
 1. sessão válida + permissão appointments:create:self
 2. zod: data futura, formato ISO com offset
 3. carrega serviço ativo + profissional ativo + vínculo profissional↔serviço
 4. recalcula disponibilidade (autoridade)
 5. transação:
      SELECT professional FOR UPDATE
      revalida conflito
      INSERT appointment (snapshots de preço/duração, service_date local)
      INSERT appointment_items
      INSERT appointment_status_history (NULL → PENDING)
      INSERT audit_logs (appointment.create)
 6. 201 { appointment }  → UI mostra confirmação com data/hora/endereço
 7. e-mail de confirmação (falha de e-mail não desfaz o agendamento: outbox)
```

Conflito de constraint (`23P01`) → rollback → 409 com mensagem clara.

### 5.3 Máquina de estados

```
PENDING ──confirmar──► CONFIRMED ──cliente chegou──► IN_PROGRESS ──concluir──► COMPLETED
   │                       │                             │
   │cancelar               │cancelar/no-show             │
   ▼                       ▼                             ▼
CANCELED                CANCELED / NO_SHOW           (estado final)
   │
   └──reagendar──► RESCHEDULED  +  novo appointment (rescheduled_from_id)

COMPLETED, CANCELED, NO_SHOW, RESCHEDULED = estados finais.
Toda transição grava appointment_status_history + audit_log.
```

Transição inválida (ex.: concluir um agendamento cancelado) → **409 `INVALID_STATE`**.
Conclusão é idempotente: `UPDATE ... WHERE status IN ('CONFIRMED','IN_PROGRESS')` e, se
`rowCount = 0`, nada é duplicado.

### 5.4 Reagendamento e cancelamento

- Ambos respeitam `cancel_min_hours` / `reschedule_min_hours` de `business_settings`
  (staff pode sobrepor com motivo obrigatório, registrado em auditoria).
- Reagendar **não altera** o registro antigo: ele vira `RESCHEDULED` e um novo é criado com
  `rescheduled_from_id`. O histórico fica completo e auditável.
- Cancelamento por cliente grava `canceled_by` + `cancel_reason`; se havia pagamento `PAID`,
  gera `financial_transaction` de estorno (`EXPENSE`, categoria "Estornos") — nunca apaga a receita.
- Bloqueio de horário (`blocked_times`) só é aceito se não houver agendamento ativo no intervalo
  (validado em transação).

### 5.5 Agenda do profissional

- Visões dia / semana / mês, com filtro por profissional (já preparado para vários).
- Ações por clique no agendamento: confirmar, chegar, concluir, no-show, reagendar, cancelar.
- Criação manual: seleciona cliente existente ou cadastra na hora; preço pode divergir do catálogo
  **apenas** com registro do motivo (auditoria).
- Concluir abre painel de pagamento + prévia da baixa de estoque.

---

## 6. Funcionamento do estoque

### 6.1 Princípio: ledger append-only + cache

`stock_movements` é a verdade. `products.current_stock` é um cache atualizado **na mesma
transação** do movimento, para leitura rápida. Uma rotina `npm run stock:reconcile` compara
`SUM(quantity_delta)` com `current_stock` e reporta divergências (não corrige sozinha).

### 6.2 Tipos de movimento

| Tipo | Efeito | Origem |
|---|---|---|
| `PURCHASE_IN` | + | Entrada manual (compra) — pode gerar despesa pendente |
| `SERVICE_OUT` | − | Conclusão de atendimento com `auto_consume_stock` |
| `SALE_OUT` | − | Venda de produto no balcão (gera receita) |
| `ADJUSTMENT` | ± | Inventário (obrigatório motivo) |
| `LOSS` | − | Perda/avaria (obrigatório motivo) |
| `RETURN` | + | Devolução ao fornecedor/estorno |

Cada movimento grava: produto, tipo, `quantity_delta` assinado, custo unitário no momento,
data/hora, **responsável** (`created_by`), motivo e vínculos (`appointment_id`,
`financial_transaction_id`).

### 6.3 Baixa automática por serviço

Configuração: `services.auto_consume_stock = true` + linhas em `service_product_consumption`
(ex.: Barba → 1 lâmina; Corte → 5 ml de pomada).

Na conclusão do atendimento, dentro da transação:

```
para cada insumo configurado do serviço:
   se produto.track_stock:
      quantidade = insumo.quantity × quantidade de itens do serviço
      INSERT stock_movements (SERVICE_OUT, −quantidade, appointment_id, created_by)
      UPDATE products SET current_stock = current_stock - quantidade
      CHECK current_stock >= 0  (falha → 422 STOCK_INSUFFICIENT, tudo reverte)
```

Se o estoque for insuficiente, a conclusão é bloqueada com mensagem explícita e link para ajuste —
melhor bloquear do que gravar estoque negativo silencioso. Desligar `auto_consume_stock` mantém o
serviço funcionando sem baixa (configuração por serviço, como pedido).

### 6.4 Alertas e relatórios

- Alerta quando `current_stock <= min_stock` (dashboard + badge no menu).
- "Produtos mais utilizados": soma de `|quantity_delta|` por `SERVICE_OUT` no período.
- "Mais vendidos": soma por `SALE_OUT`, com receita associada.
- Valor estimado do estoque: `Σ current_stock × cost_cents` (custo) e, se houver, a preço de venda.
- Histórico filtrável por produto, tipo, responsável e período.

---

## 7. Módulo financeiro

### 7.1 Regra de reconhecimento (explícita na UI)

> **Faturamento ≠ lucro.**
> Receita é reconhecida quando o **atendimento é concluído e o pagamento é registrado como pago**
> (`PAID` + `paid_at`). Agendamento criado **não** é receita. Atendimento concluído com pagamento
> pendente entra em **A receber**, não em faturamento.
>
> **Resultado estimado = receitas pagas − despesas pagas** (regime de caixa), no período.
> Relatórios oferecem também visão por **competência** (`competence_date`), sempre rotulada.

Regras anti-duplicidade:
- 1 `payment` por atendimento (`UNIQUE appointment_id`).
- 1 receita por pagamento (`UNIQUE payment_id`).
- Concluir duas vezes o mesmo atendimento não gera segunda receita (transição guardada).
- Estorno é lançamento novo de sinal contrário; o original permanece.

### 7.2 Fluxo de conclusão do atendimento (uma transação)

```
1. UPDATE appointment → COMPLETED WHERE status IN ('CONFIRMED','IN_PROGRESS')  (guarda de idempotência)
2. se não atualizou → 409 INVALID_STATE (nada acontece)
3. INSERT payment (method, amount, status)
4. se status = PAID:
      INSERT financial_transactions (INCOME, appointment_id, payment_id, paid_at, categoria)
5. para cada insumo (se auto_consume_stock):
      INSERT stock_movements + UPDATE products.current_stock
6. INSERT appointment_status_history + audit_logs
COMMIT  → se qualquer passo falhar, tudo reverte
```

### 7.3 Indicadores

| Indicador | Definição técnica |
|---|---|
| Faturamento do dia/semana/mês/ano | `SUM(amount_cents)` de `INCOME` com `status='PAID'` e `paid_at` no intervalo (fuso Bahia) |
| Total recebido | idem, sem recorte de período |
| A receber | `INCOME` com `status='PENDING'` (com `due_date`) |
| Despesas | `SUM` de `EXPENSE` `PAID` no período |
| Lucro estimado | receitas pagas − despesas pagas |
| Ticket médio | faturamento ÷ nº de atendimentos concluídos no período |
| Serviços realizados | `COUNT` de `COMPLETED` |
| Serviços mais agendados | `GROUP BY` em `appointment_items.name_snapshot` |
| Receita por forma de pagamento | `GROUP BY payments.method` |
| Fluxo de caixa | por dia: entradas pagas, saídas pagas, saldo acumulado |
| Comparação entre meses | mesma agregação, 12 meses, com % de variação |

### 7.4 Receitas e despesas

- Receita automática: conclusão de atendimento (serviços) e venda de produto.
- Receita manual: "outras entradas" com categoria e descrição obrigatórias.
- Despesa: descrição, categoria, valor, vencimento, pagamento, status, forma, observações e
  fornecedor opcional. Vencida e não paga aparece como alerta no dashboard.
- Editar valor de lançamento **pago** exige motivo e gera auditoria com `before`/`after`
  (não é reescrita silenciosa).

---

## 8. Estrutura de pastas

```
BarberMax/
├─ docs/                               # esta documentação
├─ prisma/
│  ├─ schema.prisma
│  ├─ migrations/                      # versionadas (inclui SQL manual do EXCLUDE)
│  └─ seed/                            # reference.ts (prod) · demo.ts (dev)
├─ public/                             # estáticos, ícones, og-image
├─ src/
│  ├─ app/
│  │  ├─ (public)/                     # landing, serviços, contato, política LGPD
│  │  ├─ (auth)/                       # login, cadastro, esqueci-senha, redefinir
│  │  ├─ (client)/minha-conta/         # agendamentos, histórico, dados
│  │  ├─ (staff)/painel/               # dashboard, agenda, serviços, clientes,
│  │  │                                # estoque, financeiro, configurações
│  │  ├─ (admin)/admin/                # dashboard, usuários, barbearia, auditoria
│  │  ├─ api/v1/                       # auth, appointments, services, products,
│  │  │                                # stock, finance, users, admin, availability
│  │  ├─ layout.tsx · globals.css · not-found.tsx · error.tsx
│  │  └─ setup/                        # configuração inicial do admin master
│  ├─ components/
│  │  ├─ ui/                           # botão, input, dialog, table, badge, toast…
│  │  ├─ layout/                       # sidebar, topbar, shells por perfil
│  │  ├─ charts/                       # wrappers Recharts
│  │  └─ forms/                        # formulários por domínio
│  ├─ domain/                          # PURO, testável sem banco
│  │  ├─ availability.ts · booking.ts · money.ts · time.ts
│  │  ├─ permissions.ts · stock.ts · finance.ts · appointment-status.ts
│  ├─ server/
│  │  ├─ db/                           # client.ts, transações, repositórios
│  │  ├─ auth/                         # sessão, senha, rbac, guards
│  │  ├─ services/                     # casos de uso por módulo
│  │  ├─ audit/ · mail/ · storage/
│  │  └─ http/                         # envelope de resposta, map de erros
│  ├─ lib/                             # env (zod), utils, formatadores
│  ├─ styles/
│  └─ types/
├─ tests/
│  ├─ unit/                            # vitest (domínio)
│  ├─ integration/                     # vitest + Postgres real (barbermax_test)
│  └─ e2e/                             # playwright
├─ .env.example · .gitignore · next.config.ts
├─ prisma.config.ts · tailwind/postcss
├─ vitest.config.ts · playwright.config.ts · eslint.config.mjs
└─ package.json · tsconfig.json
```

Convenções de código: TypeScript `strict`, sem `any` implícito; nomes de arquivos em
`kebab-case`; componentes exportados nomeados; toda função pública de serviço documentada com
o efeito colateral (ex.: "grava auditoria e movimento de estoque").

---

## 9. Plano de desenvolvimento por etapas

Cada etapa termina com um **critério de aceite verificável** e testes antes de avançar.

| # | Etapa | Entregas | Critério de aceite |
|---|---|---|---|
| 1 | Planejamento | Este documento, modelagem, matriz RBAC | Aprovação |
| 2 | Fundação | Scaffold Next/TS/Tailwind, Prisma + Postgres, migrations, `business_settings`, sessão + Argon2id, RBAC, layout base, `/setup` do admin, healthcheck, CI | Login/logout reais; rotas privadas bloqueiam sem sessão; migration aplicada; `build` limpo |
| 3 | Agendamento | Catálogo público, motor de disponibilidade, criação/cancelamento/reagendamento, agenda dia/semana/mês | Dois agendamentos simultâneos no mesmo slot: um 201, outro 409 (teste de corrida real) |
| 4 | Gestão profissional | Dashboard operacional, CRUD de serviços + consumo, clientes, horários/bloqueios | Dashboard reflete dados reais; serviço inativado some do catálogo mas histórico permanece |
| 5 | Estoque | Produtos, movimentos, alertas, baixa automática na conclusão | Concluir atendimento gera movimento e desconta estoque na mesma transação; saldo nunca negativo |
| 6 | Financeiro | Receitas, despesas, pagamentos, indicadores, gráficos, relatórios, exportação CSV | Concluir 2× não duplica receita; lucro = receitas pagas − despesas pagas; testes de cálculo |
| 7 | Admin master | Gestão de usuários/permissões, visão global, auditoria com filtros, step-up auth | Profissional recebe 403 em qualquer rota admin; toda ação sensível aparece na auditoria |
| 8 | Testes e publicação | Playwright E2E, testes de permissão/tempo real, revisão LGPD, env vars, deploy Vercel + backup documentado | Suíte verde; deploy acessível; `migrate deploy` validado; checklist de segurança assinado |

Detalhe de execução por etapa: migrations incrementais (nunca "big bang"), seed de referência
idempotente, testes de domínio antes da UI, e um pequeno conjunto de dados de demonstração
**apenas** em ambiente local.

---

## 10. Riscos técnicos e mitigação

| Risco | Impacto | Mitigação |
|---|---|---|
| Overbooking por corrida | Alto — cliente chega sem vaga | Lock `FOR UPDATE` + `EXCLUDE` no banco + 409 amigável + teste de concorrência obrigatório |
| Esgotar conexões do Postgres na Vercel | Alto — app fora do ar | URL pooled + pool `pg` pequeno + `connectionTimeoutMillis`; cache de leitura para catálogo |
| Fuso horário / virada de dia | Médio — agenda e caixa no dia errado | UTC no banco, `America/Bahia` na apresentação, `service_date` derivado no servidor |
| `prisma@latest` = RC 8 | Alto — build quebrado | Versões exatas fixadas; lockfile commitado |
| Prisma 7: generator `prisma-client` e `output` obrigatório | Médio — imports errados | Configuração explícita em `schema.prisma` + adapter `@prisma/adapter-pg` |
| `@node-rs/argon2` nativo na Vercel | Médio — falha em runtime | Testar no deploy de staging (linux-x64); fallback documentado `node:crypto scrypt` |
| Constraint `EXCLUDE` não suportada pelo schema Prisma | Médio — regra ausente | SQL manual em migration, versionado e testado |
| Dinheiro em float | Alto — centavos divergentes | `Int` de centavos em todo o sistema, formatação só na borda |
| Duplicidade de receita ao concluir 2× | Alto — caixa inflado | Transição de estado guardada + `UNIQUE(payment_id)` + idempotência testada |
| Estoque negativo silencioso | Médio — relatórios mentem | `CHECK current_stock >= 0` + reconciliação ledger×cache |
| Auditoria incompleta | Alto — LGPD e disputas | `AuditLog` na mesma transação; checklist por mutação sensível; testes de auditoria |
| LGPD: direito à exclusão vs. histórico fiscal | Alto — conflito legal | Anonimização do `customer` (nome/telefone/e-mail), preservando valores e ids; consentimento registrado; política publicada |
| Migrations destrutivas em produção | Alto — perda de dados | Deploy em 2 fases; backup antes; `migrate deploy` só com revisão |
| Imagens de serviço em serverless | Baixo — upload falha | Vercel Blob/URL externa, limite de tamanho e tipo validado no servidor |
| Função serverless estourando tempo em relatórios | Médio — 504 | Agregações em SQL (não em JS), índices por período, paginação |
| Enumeração de contas no login/reset | Médio — privacidade | Respostas genéricas, rate limit, tempo de resposta constante |
| Dados de demonstração vazando para produção | Alto — confusão contábil | `seed:demo` bloqueado quando `NODE_ENV=production`; nunca roda em deploy |
| Funcionalidades só no front-end | Alto — fraude | Regra: toda regra existe em `server/services` + teste de API direta com token de outro perfil |

---

## 11. Suposições assumidas (revisáveis)

1. **Uma barbearia** por instalação (não multi-tenant). O schema já tem `professionals` N:N com
   serviços, então adicionar vários profissionais não exige migração estrutural. Multi-tenant
   seria uma migração aditiva posterior (`tenant_id` + RLS), documentada quando necessário.
2. **E-mail transacional** via Resend (ou SMTP) configurável por env var. Sem provedor, o link de
   reset é gravado no log apenas em desenvolvimento — em produção, o envio é obrigatório.
3. **Pagamentos** são registrados manualmente pelo profissional (dinheiro/Pix/cartão). Integração
   com gateway (Mercado Pago/Stripe) fica como evolução: `payments.external_ref` já reserva o campo.
4. **Sem app mobile nativo** — PWA responsivo atende o uso no celular.
5. **Fuso `America/Bahia`** como padrão, configurável em `business_settings`.
6. **Não há dados fictícios em produção**; dados de demonstração são opt-in e locais.

---

## 12. Critérios de qualidade antes de cada entrega

- [ ] `npm run typecheck` e `npm run lint` sem erros
- [ ] `npm run build` limpo (Turbopack)
- [ ] Testes de domínio e de integração verdes
- [ ] Toda rota privada responde 401/403 sem sessão/permissão (testado via API direta)
- [ ] Nenhum segredo em código ou em log
- [ ] Nenhum `TODO` silencioso: ou resolvido, ou registrado como pendência conhecida
- [ ] Lista de arquivos criados/modificados informada ao final de cada etapa
