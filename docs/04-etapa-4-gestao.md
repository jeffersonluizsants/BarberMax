# Etapa 4 — Gestão profissional (concluída)

Data: 2026-12-10
Depende de: Etapas 2 e 3

---

## O que foi implementado

### Gestão de serviços
- Listagem completa (ativos, inativos e removidos) com busca de status.
- Criação e edição com nome, descrição, categoria, preço, duração, buffers,
  imagem, ordem, status e profissionais habilitados.
- **Configuração de consumo de estoque por serviço**: vínculo com produtos e
  quantidade por atendimento, ativado por um interruptor (`autoConsumeStock`).
- Desativar remove da vitrine imediatamente; o histórico permanece.
- Exclusão com regras:
  - **bloqueada** se houver agendamento futuro ativo;
  - **desativa** (sem apagar) se o serviço já teve histórico;
  - **soft delete real** apenas se nunca foi usado.

### Gestão de clientes
- Busca por nome, telefone (comparando só dígitos) ou e-mail.
- Cadastro de cliente de balcão (sem conta de login).
- Ficha com dados, consentimento LGPD e histórico de atendimentos.
- Edição com validação de telefone único.
- **Anonimização LGPD** (art. 18) para admin: apaga dados pessoais, desativa a
  conta e revoga sessões, preservando os registros financeiros exigidos por lei.

### Agenda multi-visão
- **Dia**, **semana** e **mês**, com navegação anterior/próximo/hoje.
- Visão mensal com grade de 6 semanas, destaque do dia atual e prévia dos
  agendamentos por dia (clique abre a visão diária).
- Card expansível com cliente, telefone, serviço, valor, profissional,
  observação e ações contextuais por status.
- Transições: confirmar, cliente chegou, concluir, cancelar, não compareceu.
- **Criação manual** de agendamento com busca de cliente e horários reais.
- **Reagendamento dedicado**: calcula slots excluindo o próprio agendamento,
  preservando o registro original como `RESCHEDULED`.
- **Bloqueio de horários** (almoço, folga, manutenção) com validação de conflito.

### Configurações
- Dados da barbearia: nome, razão social, documento, contato, endereço completo.
- Regras de agendamento: granularidade de slot, antecedência mínima, janela de
  agenda, prazos de cancelamento e reagendamento, taxa de falta, fuso horário.
- **Horários de funcionamento** por dia da semana, com pausa opcional.
- Exceção por profissional (sobrepõe a regra geral).

---

## Decisões de negócio documentadas

### Alterar um serviço não reescreve o passado
Preço e duração são gravados como **snapshot** no agendamento. Mudar o catálogo
afeta apenas agendamentos criados depois. Um cliente que fechou por R$ 45
continua com R$ 45 — reajustar silenciosamente um acordo já feito é problema,
não feature.

### Excluir ≠ desativar
- **Desativar** (`isActive = false`): some da vitrine, histórico intacto. É o
  caminho normal quando o serviço sai do cardápio.
- **Excluir**: só quando nunca houve uso. Se já houve, o sistema desativa e
  avisa. Se há agendamento futuro, bloqueia com orientação.

### Reagendar cria, não edita
O registro antigo vira `RESCHEDULED` e um novo é criado com `rescheduled_from_id`.
Assim a auditoria mostra exatamente o que aconteceu, quando e por quem.

### Buffers fazem parte da ocupação
O intervalo bloqueado é `[início − preparação, fim + limpeza)`. Isso evita
encaixar dois atendimentos sem o tempo de organização entre eles, e a constraint
`EXCLUDE` do banco usa exatamente esse intervalo.

---

## Resultados dos testes

| Suíte | Testes | Resultado |
|---|---|---|
| Unitários — calendário (semana/mês) | 13 | ✅ |
| Unitários — validações (serviço, cliente, horários, config) | 23 | ✅ |
| Unitários — disponibilidade | 30 | ✅ |
| Unitários — dinheiro | 11 | ✅ |
| Unitários — fuso | 14 | ✅ |
| Unitários — RBAC | 9 | ✅ |
| Integração — ciclo de vida do serviço | 6 | ✅ |
| Integração — concorrência e constraints | 9 | ✅ |
| Integração — integridade de fuso | 3 | ✅ |
| **Total automatizado** | **118** | **✅** |
| Fluxo HTTP da Etapa 4 | 28 | ✅ |

### Cobertura do teste de ciclo de vida
- Serviço nunca usado → soft delete com `deletedAt`.
- Serviço com histórico → só desativa; itens históricos seguem legíveis.
- Preço do snapshot imutável após reajuste do catálogo.
- Agendamento futuro bloqueia exclusão.
- Agendamento passado não bloqueia.

### Fluxo HTTP validado (28 verificações)
Criação/edição/desativação de serviço, catálogo público refletindo o estado,
rejeição de preço negativo, isolamento de permissões (cliente recebe 403),
cadastro e edição de cliente, telefone duplicado, ficha com histórico,
configurações, horários com pausa inválida rejeitada, visões de agenda,
bloqueio de horário e limpeza.

### Validação manual no navegador
- Landing, login, painel, serviços, clientes, configurações e agenda.
- Agendamento manual criado pela agenda (`BM-FKTS9`, 10/12 10:00).
- Reagendamento pela UI: `BM-FKTS9` → `RESCHEDULED`, novo `BM-SUPHF` às 10:30
  com `rescheduled_from_id` preenchido e histórico consistente.
- Zero erros de console nas páginas verificadas.

---

## Arquivos criados

**Domínio**
- `src/domain/calendar.ts` — semanas, grade mensal, navegação de mês

**Validações**
- `src/lib/validations/services.ts`
- `src/lib/validations/customers.ts`
- `src/lib/validations/settings.ts`

**Serviços**
- `src/server/services/service-management.ts`
- `src/server/services/customer-service.ts`
- `src/server/services/settings-service.ts`

**API**
- `src/app/api/v1/admin/services/route.ts`
- `src/app/api/v1/admin/services/[id]/route.ts`
- `src/app/api/v1/admin/services/meta/route.ts`
- `src/app/api/v1/admin/customers/route.ts`
- `src/app/api/v1/admin/customers/[id]/route.ts`
- `src/app/api/v1/admin/settings/route.ts`
- `src/app/api/v1/admin/hours/route.ts`
- `src/app/api/v1/admin/availability/route.ts`

**Interface**
- `src/components/ui/modal.tsx` (Radix Dialog)
- `src/components/ui/select.tsx` (Select, Textarea, Switch)
- `src/components/staff/services-manager.tsx`
- `src/components/staff/customers-manager.tsx`
- `src/components/staff/agenda-board.tsx`
- `src/components/staff/settings-manager.tsx`
- `src/app/(staff)/painel/servicos/page.tsx`
- `src/app/(staff)/painel/clientes/page.tsx`
- `src/app/(staff)/painel/configuracoes/page.tsx`
- `src/app/(staff)/painel/agenda/page.tsx` (reescrita)

**Testes**
- `tests/unit/calendar.test.ts`
- `tests/unit/validations-training.test.ts`
- `tests/integration/service-lifecycle.test.ts`
- `scripts/test-management-flow.ps1`

**Modificados**
- `src/server/services/appointment-service.ts` — `listAgendaRange`
- `src/server/services/availability-service.ts` — `excludeAppointmentId`
- `src/components/ui/field.tsx` — suporte a `className`
- `src/lib/format.ts` — exporta `formatDateTimePtBr`
- `src/lib/validations/services.ts` — tipos de saída do schema

---

## Pendências conhecidas

- **Produtos ainda não têm tela**: a configuração de consumo por serviço existe e
  é funcional, mas o cadastro de produtos é a Etapa 5. Até lá, a UI informa que
  nenhum produto está cadastrado.
- **Conclusão de atendimento ainda não gera receita**: o pagamento, a baixa de
  estoque e o lançamento financeiro na conclusão são as Etapas 5 e 6. Hoje
  concluir apenas muda o status.
- **Visão de semana no desktop < 1024px** empilha os dias em coluna (decisão
  responsiva). Em telas maiores vira grade de 7 colunas.
- **Anonimização LGPD** está exposta apenas na API para admin; a tela entra na
  Etapa 7 (gestão de usuários).

---

## Próxima etapa (5) — Estoque

1. CRUD de produtos (SKU, unidade, custo, preço, fornecedor, estoque mínimo).
2. Movimentações append-only com responsável e motivo.
3. Baixa automática na conclusão do atendimento (transacional).
4. Alertas de estoque mínimo e valor estimado.
5. Relatórios de produtos mais usados e mais vendidos.
6. Reconciliação ledger × saldo.

Critério de aceite: concluir um atendimento desconta os produtos configurados na
mesma transação, sem permitir saldo negativo.
