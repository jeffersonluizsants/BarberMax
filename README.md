# BarberMax

Sistema web completo de agendamento e gestão para barbearia, com três perfis de
acesso: cliente, profissional (proprietário) e administrador master.

**Status:** todas as 8 etapas concluídas — sistema funcional, testado e pronto
para publicação.

| Etapa | Entrega |
|---|---|
| 1 | Arquitetura, modelagem e plano |
| 2 | Fundação: autenticação, RBAC, banco, auditoria |
| 3 | Agendamento: disponibilidade, criação, cancelamento, reagendamento |
| 4 | Gestão profissional: serviços, clientes, agenda, configurações |
| 5 | Estoque: produtos, movimentações, baixa automática, relatórios |
| 6 | Financeiro: receitas, despesas, indicadores, gráficos |
| 7 | Administração master: usuários, permissões, auditoria, LGPD |
| 8 | Testes, CI, deploy e documentação de operação |

---

## Stack

| Camada | Tecnologia |
|---|---|
| Framework | Next.js 16.5 (App Router, Turbopack) |
| UI | React 19 + Tailwind CSS 4 + Recharts |
| Banco | PostgreSQL 17 (Neon em produção) |
| ORM | Prisma 7.10 + `@prisma/adapter-pg` |
| Validação | Zod 4 (schema único no cliente e no servidor) |
| Senha | Argon2id (`@node-rs/argon2`) |
| Testes | Vitest (unitário + integração com Postgres real) |
| CI | GitHub Actions |

---

## Começando

### 1. Pré-requisitos

- Node.js 20.9+
- PostgreSQL 15+ local (ou uma connection string do Neon)

### 2. Instalar dependências

```bash
npm install
```

### 3. Configurar ambiente

```bash
copy .env.example .env
```

Ajuste `DATABASE_URL`, `DIRECT_URL` e gere `AUTH_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### 4. Criar os bancos

```bash
createdb barbermax_dev
createdb barbermax_test
```

### 5. Migrations e dados de referência

```bash
npm run db:migrate
npm run db:seed
```

### 6. Administrador master

```bash
npm run admin:create -- --email seu@email.com
```

A senha é gerada aleatoriamente e exibida **uma única vez**. Não existe senha
fixa no código-fonte; se já houver um ADMIN, o script recusa criar outro.

### 7. Rodar

```bash
npm run dev
```

Acesse `http://localhost:3000`.

**Dados de demonstração (opcional, apenas local):**

```bash
npm run db:seed -- --demo
```

Cria `cliente@demo.local` e `profissional@demo.local` (senha `Demo1234`), seis
serviços, cinco produtos com consumo configurado, dois atendimentos concluídos
com receita e três despesas. Bloqueado em produção.

---

## Scripts

| Comando | Função |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Build de produção |
| `npm run typecheck` | Verificação de tipos |
| `npm test` | Testes unitários e de integração |
| `npm run db:migrate` | Migrations em desenvolvimento |
| `npm run db:deploy` | Migrations em produção (**usar na Vercel**) |
| `npm run db:seed` | Dados de referência (seguro em produção) |
| `npm run admin:create` | Cria o administrador master |
| `npm run db:studio` | Prisma Studio |

---

## O que o sistema faz

### Cliente
- Landing com catálogo real (preço, duração, profissionais).
- Agendamento em 4 passos com horários livres em tempo real.
- Área com próximos agendamentos, histórico, cancelar e reagendar.
- **Fidelidade**: saldo, extrato, catálogo de recompensas e progresso.
- **Cartão fidelidade**: 10 serviços pagos = 1 benefício, com histórico.
- **Loja**: catálogo de produtos, carrinho e pedido com número.
- **Meus pedidos**: status operacional e financeiro independentes.
- **Meu plano**: planos mensais, utilização, mensalidades e cancelamento.
- Cadastro, login, recuperação e troca de senha.

### Profissional
- **Dashboard** com atendimentos do dia, faturamento pago, próximo cliente,
  pendências de loja/fidelidade/assinaturas e alertas de estoque.
- **Agenda** em dia, semana e mês; criação manual, reagendamento, bloqueios,
  filtro por profissional e conclusão com benefício do cartão ou assinatura.
- **Equipe** com cadastro de barbeiros e recepcionistas, login próprio, papéis,
  serviços habilitados, escala individual, ativação/desativação e senha temporária.
- **Serviços** com preço, duração, buffers, profissionais, consumo de estoque e
  pontuação de fidelidade específica.
- **Clientes** com busca, ficha e histórico de atendimentos.
- **Fidelidade** com pontos, selos, resgates a validar e uso de benefícios.
- **Pedidos da loja** com separação, reserva, entrega, pagamento e estorno.
- **Assinaturas** com mensalidades, inadimplência, renovação e cancelamento.
- **Estoque** com movimentações append-only, reservas de pedido, baixa automática
  e conciliação.
- **Financeiro** com receitas, despesas, lucro, ticket médio e gráficos.
- **Relatórios** de equipe, serviços, fidelidade, loja e assinaturas.
- **Configurações** da barbearia, horários e reserva de pedidos.

### Barbeiro e recepcionista
- **Barbeiro**: login próprio, apenas a própria agenda, conclui os próprios
  atendimentos; não vê financeiro, configurações, equipe nem a agenda de colegas.
- **Recepcionista**: agenda geral, criação/reagendamento/cancelamento, cadastro
  de clientes, pedidos e apoio na confirmação de pagamentos; sem acesso ao
  financeiro completo, configurações ou gestão da equipe.

### Administrador master
- Tudo do profissional, mais:
- **Usuários**: criar, editar, ativar/desativar, redefinir senha e papéis.
- **Fidelidade**: regras de pontos, meta do cartão e catálogo de recompensas.
- **Assinaturas**: planos, assinantes, mensalidades e inadimplência.
- **Pedidos**: visão global da loja.
- **Auditoria**: filtros por ação, entidade e período, com antes × depois.
- **Privacidade**: anonimização LGPD preservando o histórico financeiro.
- **Relatórios** e **indicadores** globais da plataforma.

---

## Verificações executadas

| Verificação | Resultado |
|---|---|
| Testes automatizados | **161/161** |
| Fluxo HTTP de autenticação | 19/19 |
| Fluxo HTTP de agendamento | 24/24 |
| Fluxo HTTP de gestão | 28/28 |
| Fluxo HTTP de estoque | 24/24 |
| Fluxo HTTP financeiro | 22/22 |
| Fluxo HTTP administrativo | 19/19 |
| Fluxo HTTP equipe e permissões | 23/23 |
| Fluxo HTTP fidelidade e cartão | 13/13 |
| Fluxo HTTP loja, pedidos e estoque | 14/14 |
| Fluxo HTTP assinaturas | 13/13 |
| Concorrência: 8 clientes no mesmo slot | 1 criado, 7 recusados |
| Concorrência no build de produção | 1 criado, 7 recusados |
| Conciliação estoque × ledger | 0 divergências |
| Typecheck e build | limpos |
| Senhas em texto no banco | 0 |

---

## Estrutura

```
prisma/
  schema.prisma          modelo de dados
  migrations/            SQL versionado (inclui EXCLUDE anti-overbooking)
  seed/                  reference.ts (prod) · demo.ts (dev)
src/
  app/
    (public)/            landing, agendar, termos, privacidade
    (auth)/              login, cadastro, recuperação, troca de senha
    (client)/            área do cliente
    (staff)/             painel, agenda, serviços, clientes, estoque,
                         financeiro, configurações
    (admin)/             dashboard, usuários, auditoria, privacidade
    api/v1/              Route Handlers (Vercel Functions)
  domain/                regras puras: money, time, availability, calendar,
                         stock, finance, permissions
  server/
    auth/                senha, sessão, tokens, guards
    services/            casos de uso por módulo
    db/                  Prisma Client
    audit/               trilha de auditoria
    http/                envelope de erro
  components/            ui, booking, staff, admin, forms, layout
tests/
  unit/                  domínio e validações (sem banco)
  integration/           PostgreSQL real
scripts/                 CLI de admin e testes de fluxo HTTP
docs/                    arquitetura + relatório de cada etapa
```

---

## Decisões arquiteturais

**Dinheiro em centavos (`Int`).** Elimina erro de ponto flutuante. Formatação só
na borda de exibição.

**UTC no banco, `America/Bahia` na aplicação.** `new Date().getHours()` depende do
fuso do servidor (UTC na Vercel). Todo cálculo de "dia comercial" passa por
`src/domain/time.ts`.

**Fuso da sessão PostgreSQL forçado em UTC** (`options: "-c timezone=UTC"`).
Sem isso o banco herda o fuso do SO, o driver envia o instante sem offset e o
valor é gravado deslocado (+3h no Brasil) — o driver compensa na leitura e
esconde o erro, mas relatórios SQL veriam o horário errado.
Ver `tests/integration/timezone-integrity.test.ts`.

**Anti-overbooking no banco.** Duas requisições simultâneas passariam pela
checagem de aplicação ao mesmo tempo. A constraint `EXCLUDE USING gist` faz o
PostgreSQL recusar a segunda escrita; o intervalo inclui os buffers.

**Leituras dentro do `tx`.** As funções recebem um `DbClient`; em transação usam
o cliente transacional. Fora isso, o `SELECT … FOR UPDATE` não protegeria nada.

**Snapshots preservam acordos.** O agendamento guarda preço, duração e buffers
do momento da criação. Reajustar o catálogo não reescreve o passado.

**Excluir ≠ desativar.** Desativar tira da vitrine e mantém o histórico. Excluir
só quando nunca houve uso; com agendamento futuro, o sistema bloqueia.

**Estoque é ledger, não campo.** `stock_movements` é imutável; `currentStock` é
cache. Três camadas impedem saldo negativo: validação, `UPDATE ... WHERE
currentStock >= qtd` e o `CHECK` do banco.

**Receita exige pagamento.** Agendamento criado não é faturamento. Lucro =
receitas pagas − despesas pagas (regime de caixa). Anti-duplicidade garantida por
`UNIQUE(appointmentId)` em `payments` e `UNIQUE(paymentId)` em
`financial_transactions`.

**Guards com semânticas distintas.** Em Route Handlers, `requirePermission` lança
erro (vira JSON). Em Server Components, `requirePagePermission` redireciona —
lançar exceção em RSC produz 500 feio para o usuário.

**`pg` fixado em 8.16.3.** A partir da 8.17 o driver emite aviso de depreciação
no `BEGIN` do adapter do Prisma. Revisar antes de atualizar.

---

## Deploy

Guia completo em [`docs/08-operacao-deploy.md`](docs/08-operacao-deploy.md).
Resumo:

```bash
npx prisma migrate deploy   # nunca `migrate dev`
npm run db:seed
npm run admin:create -- --email seu@email.com
```

A Vercel usa `prisma generate && next build`, região `gru1` (São Paulo), e o CI
do GitHub roda typecheck, testes e build em cada push.

---

## Documentação

- `docs/01-arquitetura-e-modelagem.md` — arquitetura, modelagem, riscos
- `docs/02-etapa-2-fundacao.md` — fundação e segurança
- `docs/03-etapa-3-agendamento.md` — disponibilidade e concorrência
- `docs/04-etapa-4-gestao.md` — gestão profissional
- `docs/05-etapa-5-estoque.md` — estoque e baixa automática
- `docs/06-etapa-6-financeiro.md` — financeiro e anti-duplicidade
- `docs/07-etapa-7-admin.md` — administração master
- `docs/08-operacao-deploy.md` — deploy, backup e segurança

---

## Pendências conhecidas (evolução, não bloqueio)

- **E-mail transacional**: em desenvolvimento o link de redefinição aparece no
  log; em produção `MAIL_PROVIDER` é obrigatório e validado no envio.
- **Exportação CSV** de relatórios financeiros e de estoque.
- **Tela de receita por serviço**: o serviço `getRevenueByService` existe, falta UI.
- **Permissões granulares por usuário**: hoje o controle é por papel.
- **Custo médio de estoque**: entradas com custo diferente não recalculam.
- **Termos e privacidade**: texto preliminar, precisa de revisão jurídica.
