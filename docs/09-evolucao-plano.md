# Evolução do BarberMax — Fidelidade, Loja, Assinaturas e Equipe

Documento de análise e plano incremental. Base: sistema nas Etapas 1–8
(27 tabelas, 3 papéis, 37 rotas de API, 20 páginas, 149 testes).

> Princípio: **nada é reconstruído**. Toda funcionalidade nova se apoia no que já
> existe (RBAC, ledger de estoque, financeiro, auditoria, máquina de estados).

---

## 1. O que já existe e será reutilizado

| Necessidade nova | Estrutura existente | Como será usada |
|---|---|---|
| Barbeiros/funcionários | `professionals` (+ `professional_services`) | Já é a entidade do barbeiro. Recebe campos novos (CPF, admissão, especialidade) |
| Escala de cada barbeiro | `business_hours` com `professional_id` | Já suporta exceção por profissional — é a escala |
| Bloqueios de agenda | `blocked_times` | Já por profissional |
| Permissões de funcionário | `roles`/`permissions`/`user_roles` | Novos papéis: `BARBER`, `RECEPTIONIST` |
| Carteira do cliente | `customers` | Recebe vínculo com pontos, selos e assinatura |
| Receita de pedido/assinatura | `payments` + `financial_transactions` | Livro-caixa já único e auditável |
| Estoque | `stock_movements` (append-only) + `products.current_stock` | Reserva e baixa entram como movimentos novos |
| Loja | `products` (`sale_price_cents`, `is_active`, `track_stock`) | Catálogo público filtra por preço de venda definido |
| Serviços elegíveis | `services` + `professional_services` | Assinatura restringe por serviço |
| Contagem de selos | `appointments` (`COMPLETED` + pago) | Fonte única, com `appointment_id` único no selo |
| Auditoria | `audit_logs` | Toda operação nova grava na mesma transação |
| Idempotência | constraints UNIQUE | Base das regras anti-duplicidade |

**Conclusão:** não há necessidade de criar "Employees" nem "EmployeeSchedules"
duplicando `professionals` e `business_hours`. O que falta é o **papel** de
barbeiro/recepcionista e os campos cadastrais.

---

## 2. O que será adicionado

### 2.1 Fidelidade por pontos
Carteira com ledger append-only, catálogo de recompensas e resgate com aprovação.

### 2.2 Cartão de serviços (10 = 1 corte)
Contador por cliente com selos individuais rastreáveis e recompensa emitida ao
atingir a meta. Configurável (permite "5 barbas = 1 barba grátis" no futuro).

### 2.3 Loja de produtos
Catálogo na área do cliente, carrinho, pedido com número, dois status
independentes (operacional e financeiro) e retirada na barbearia.

### 2.4 Painel de pedidos (profissional)
Fila de pedidos com transições, confirmação de pagamento e baixa de estoque
separada da reserva.

### 2.5 Assinaturas
Planos mensais com franquia de serviços, controle de utilização por atendimento
e mensalidades com inadimplência.

### 2.6 Equipe
Novos papéis, cadastro de barbeiros com login próprio e dashboard por
profissional (sem comissões automáticas nesta fase).

---

## 3. Tabelas a criar (13)

| Tabela | Papel | Integridade principal |
|---|---|---|
| `loyalty_programs` | Configuração do programa (pontos por serviço, por real, meta de selos, expiração) | Singleton por barbearia |
| `loyalty_transactions` | Ledger de pontos (EARN, REDEEM, REVERSAL, EXPIRE, ADJUST) | `UNIQUE(source_type, source_id, kind)` — impede duplicidade |
| `loyalty_rewards` | Catálogo de recompensas | `cost_points > 0` |
| `loyalty_redemptions` | Solicitação e entrega da recompensa | `UNIQUE(code)`; débito na mesma transação |
| `service_stamps` | Um selo por atendimento elegível | `UNIQUE(appointment_id)` — impede contar 2× |
| `stamp_rewards` | Prêmio emitido ao completar a meta | `UNIQUE(customer_id, cycle_number)` |
| `product_orders` | Pedido da loja | `UNIQUE(number)`, `UNIQUE(code)` |
| `product_order_items` | Itens com snapshot de nome/preço | `quantity > 0` |
| `stock_reservations` | Reserva temporária por pedido | `UNIQUE(order_id, product_id)` |
| `subscription_plans` | Planos mensais | `price_cents > 0`, `included_services > 0` |
| `customer_subscriptions` | Assinatura ativa/vencida de um cliente | Um plano ativo por cliente (índice parcial) |
| `subscription_usages` | Consumo por atendimento | `UNIQUE(appointment_id)` |
| `subscription_payments` | Mensalidades | `UNIQUE(subscription_id, period_start)` |

---

## 4. Tabelas existentes que precisam de alteração

Todas as mudanças são **aditivas e anuláveis** — nenhum dado é perdido.

| Tabela | Alteração | Motivo |
|---|---|---|
| `professionals` | `cpf`, `hire_date`, `specialty`, `address`, `accepts_online_booking` | Cadastro de funcionário |
| `customers` | `loyalty_points` (cache), `loyalty_points_earned`, `loyalty_points_redeemed` | Leitura rápida; verdade continua no ledger |
| `services` | `loyalty_points_override` (nullable) | Serviço promocional com pontuação diferente |
| `products` | `is_visible_in_store` (default false), `store_description` | Catálogo da loja separado do estoque interno |
| `financial_transactions` | `order_id` (unique, nullable), `subscription_payment_id` (unique, nullable) | Receita de pedido/mensalidade sem duplicar com `payment_id` |
| `stock_movements` | novos valores no enum: `RESERVED`, `RESERVATION_RELEASED`, `ORDER_OUT` | Reserva e baixa de pedido no mesmo ledger |
| `business_settings` | `order_reservation_ttl_hours` (default 48) | Expiração da reserva configurável |

> `payments.appointment_id` **não** será transformado em polimórfico. Pedidos e
> mensalidades usam `financial_transactions` com vínculo próprio. Menos risco,
> menos acoplamento.

---

## 5. Telas a criar

**Cliente** (novas rotas sob `/minha-conta`)
- `/minha-conta/fidelidade` — saldo, extrato, progresso
- `/minha-conta/recompensas` — catálogo e resgate
- `/minha-conta/cartao` — cartão de 10 selos
- `/minha-conta/loja` — catálogo, carrinho, checkout
- `/minha-conta/pedidos` — lista e detalhe com os dois status
- `/minha-conta/plano` — assinatura atual, uso e mensalidades

**Profissional** (novas rotas sob `/painel`)
- `/painel/pedidos` — fila operacional da loja
- `/painel/fidelidade` — clientes, pontos, selos, resgates a validar
- `/painel/assinaturas` — assinantes, uso e inadimplência
- `/painel/equipe` — funcionários, papéis e escala

**Admin** (novas rotas sob `/admin`)
- `/admin/fidelidade` — regras de pontos e meta de selos
- `/admin/recompensas` — CRUD do catálogo
- `/admin/planos` — CRUD de planos
- `/admin/pedidos` — todos os pedidos e pagamentos
- `/admin/equipe` — visão global da equipe

---

## 6. Telas existentes com pequenas adaptações

| Tela | Ajuste |
|---|---|
| `/minha-conta` | Vira hub: cartões de fidelidade, selos, loja, plano |
| `/painel` (dashboard) | Indicadores de pedidos pendentes, resgates a validar, assinaturas vencendo |
| `/painel/agenda` | Opção "utilizar benefício da assinatura" ao concluir; filtro por profissional |
| `/painel/clientes` | Ficha mostra pontos, selos, plano, pedidos |
| `/painel/financeiro` | Receita passa a somar pedidos e mensalidades (já via ledger) |
| `/admin` | Nav e indicadores das novas áreas |
| `/agendar` | "Qualquer profissional disponível" além da escolha nominal |

Nenhuma dessas telas é reescrita: recebem blocos novos.

---

## 7. Riscos de integração e mitigação

| Risco | Impacto | Mitigação |
|---|---|---|
| **Receita duplicada na loja** | Alto — hoje `SALE_OUT` já gera receita. Se o pedido também gerar, conta 2× | Baixa por pedido usa `ORDER_OUT` (sem receita); a receita nasce só na confirmação do pagamento do pedido, com `UNIQUE(order_id)` |
| Pontos dobrados ao reconcluir | Alto | `UNIQUE(source_type, source_id)` no ledger; conclusão já é idempotente |
| Selo contado 2× | Alto | `UNIQUE(appointment_id)` em `service_stamps` |
| Resgate sem saldo / corrida | Alto | Transação + `UPDATE ... WHERE loyalty_points >= custo`; falha = rollback |
| Venda acima do estoque | Alto | Reserva + `UPDATE ... WHERE current_stock >= qtd` + CHECK do banco |
| Assinatura usada 2× no mesmo atendimento | Alto | `UNIQUE(appointment_id)` em `subscription_usages` |
| Receita fictícia em serviço de assinatura | Alto | Atendimento coberto não gera `payment` nem receita; só registro de uso |
| Funcionário com permissão acima do papel | Alto | Autorização só por RBAC no servidor; `BARBER`/`RECEPTIONIST` sem `finance:read`/`settings:write`/`users:*` |
| Migrations em tabela com dados | Médio | Colunas anuláveis + defaults; uma migration por módulo |
| Testes existentes quebrando | Médio | Novos enums/colunas não alteram contratos atuais; suíte roda a cada etapa |
| Reserva "presa" de pedido abandonado | Médio | `expires_at` + rotina de liberação; status `EXPIRED` |
| Multi-barbearia futura | Baixo | Não implementar agora; chaves já permitem `tenant_id` aditivo |

---

## 8. Ordem de implementação

| # | Módulo | Entrega | Critério de aceite |
|---|---|---|---|
| A | **Equipe e permissões** | Papéis `BARBER`/`RECEPTIONIST`, campos de funcionário, `/painel/equipe`, agenda por profissional, dashboard por barbeiro | Barbeiro loga e vê só a própria agenda; recepcionista agenda mas não abre financeiro |
| B | **Fidelidade e cartão** | Programas, ledger de pontos, catálogo, resgate, selos, `/admin/fidelidade`, `/painel/fidelidade`, `/minha-conta/fidelidade` e `/cartao` | 10 atendimentos pagos = 1 corte; pontos só após pagamento; reversão em estorno |
| C | **Loja e pedidos** | Produtos públicos, carrinho, pedido com 2 status, `/painel/pedidos`, `/minha-conta/loja` e `/pedidos` | Pedido acima do estoque é recusado; status operacional e financeiro independentes |
| D | **Estoque integrado** | Reserva, liberação, baixa na entrega, expiração | Cancelar libera reserva; entregar baixa estoque; sem saldo negativo |
| E | **Assinaturas** | Planos, assinatura, uso por atendimento, mensalidades, inadimplência | 6º uso do Premium bloqueado; mensalidade paga libera benefícios |
| F | **Dashboards e relatórios** | Indicadores por profissional, fidelidade, loja e assinaturas | Números conferem com o banco |
| G | **Ajustes finais** | Nav dos três painéis, hub do cliente, auditoria das novas ações | Nenhuma rota órfã; suíte completa verde |

Cada módulo: migration própria → serviços → API → UI → testes → relatório.

---

## 9. Suposições assumidas

1. **Assinatura cobre serviços por lista de serviços elegíveis**, não "qualquer
   corte" — permite configurar sem tocar em código.
2. **Créditos não acumulam entre meses** por padrão (configurável).
3. **Recepcionista não é `professional`**: não aparece na agenda como executor,
   mas opera a agenda.
4. **Pontos expiram** apenas se configurado (padrão: nunca).
5. **Pedido pago gera receita na confirmação**, independentemente da entrega.
6. **Comissões** ficam apenas como campos preparatórios (`commission_percent`),
   sem cálculo ou pagamento automático.

---

## 10. Execução — andamento

### Módulo A — Equipe e permissões ✅ (14/12/2026)

**Migration:** `20261214081744_team_member_fields`
- `professionals`: `cpf` (único, anulável), `phone`, `specialty`, `address`,
  `hire_date`, `accepts_online_booking`, `commission_percent_bps` (0–10000,
  com CHECK).
- Nenhum dado existente foi alterado; todas as colunas são anuláveis ou têm
  default.

**RBAC**
- Novos papéis: `BARBER` (agenda própria + conclusão dos próprios atendimentos)
  e `RECEPTIONIST` (agenda geral, cadastro e pedidos; sem financeiro/config/equipe).
- Novas permissões: `appointments:read:own`, `appointments:transition:own`,
  `team:read`, `team:write`, `orders:read`.
- Autorização de dados: `resolveAgendaScope` força o barbeiro ao próprio
  `professionalId`, mesmo que ele tente enviar outro id na requisição.
- Barbeiro não registra pagamento e não cancela/marca falta (ações da recepção
  ou do proprietário).

**Backend**
- `src/server/services/team-service.ts` — CRUD de funcionário = `User` + `Professional`,
  criação de conta com senha temporária, troca de papel, serviços habilitados,
  escala herdada da barbearia, ativação/desativação com revogação de sessões.
- Rotas: `GET/POST /api/v1/admin/team`, `GET/PATCH /api/v1/admin/team/[id]`,
  `POST /api/v1/admin/team/[id]/status`.
- Auditoria em toda criação, edição e mudança de status.

**Frontend**
- `/painel/equipe` — lista, ficha, cadastro, edição, serviços e escala.
- `/painel/agenda` — filtro por profissional para quem lê a agenda geral;
  barbeiro vê apenas a própria agenda e conclui os próprios atendimentos.
- Menu do painel filtrado por permissão; admin também escolhe os novos papéis
  em `/admin/usuarios`.

**Testes**
- 152 testes automatizados (3 novos de RBAC).
- `scripts/test-team-flow.ps1`: 23 verificações HTTP (criação, primeiro acesso,
  troca de senha, escopo, 403s, desativação/reativação).
- `typecheck` e `build` limpos.

### Módulo B — Fidelidade e cartão ✅

**Migration:** `20261214121000_loyalty`
- `loyalty_programs`, `loyalty_transactions`, `loyalty_rewards`,
  `loyalty_redemptions`, `service_stamps`, `stamp_rewards`.
- Cache em `customers`; `services.loyalty_points_override`;
  `appointments.used_stamp_reward_id`.

**Regras**
- Pontos somente em atendimento `COMPLETED` + pagamento `PAID`.
- `UNIQUE(source_type, source_id, kind)` impede pontuar/estornar duas vezes.
- Selo `UNIQUE(appointment_id)`; prêmio `UNIQUE(customer, cycle)`.
- Resgate debita com `UPDATE ... WHERE loyalty_points >= custo`.
- Estorno reverte pontos e selo; bloqueia se o prêmio já foi usado.
- Atendimento coberto por benefício não gera novo selo nem receita.

**Telas**
- Cliente: `/minha-conta/fidelidade`, `/cartao`, `/recompensas`.
- Profissional: `/painel/fidelidade` (validar resgates e usar benefícios).
- Admin: `/admin/fidelidade` (regras), `/admin/recompensas` (catálogo).
- Conclusão do atendimento permite usar o corte grátis do cartão.

### Módulos C e D — Loja, pedidos e estoque ✅

**Migration:** `20261214133000_store_orders`
- `product_orders`, `product_order_items`, `stock_reservations`.
- `products.is_visible_in_store`, `store_description`;
  `business_settings.order_reservation_ttl_hours`;
  `financial_transactions.order_id` (único); enum `ORDER_OUT`.

**Regras**
- Disponível = `current_stock - reservas ACTIVE`.
- Confirmar separação reserva com lock do produto; cancelar libera;
  entregar consome, baixa o estoque e registra `ORDER_OUT` sem receita.
- Receita nasce só na confirmação do pagamento, com `UNIQUE(order_id)`.
- Estorno cancela a receita e reverte pontos.
- Reserva vencida é liberada e o pedido cancelado com motivo.

**Telas**
- Cliente: `/minha-conta/loja` (catálogo/carrinho) e `/pedidos` (dois status).
- Profissional: `/painel/pedidos` (fila, pagamento, entrega, cancelamento).
- Admin: `/admin/pedidos`; vitrine configurada no cadastro do produto.

### Módulo E — Assinaturas ✅

**Migrations:** `20261214141500_subscriptions` e
`20261214142000_subscription_points`
- `subscription_plans`, `subscription_plan_services`, `customer_subscriptions`,
  `subscription_usages`, `subscription_payments`.
- `appointments.covered_by_subscription_id`;
  `financial_transactions.subscription_payment_id` (único);
  `loyalty_programs.subscription_service_points`.

**Regras**
- Uma assinatura vigente por cliente (índice parcial no banco).
- Consumo com lock e `UNIQUE(appointment_id)`; limite mensal conferido na
  competência.
- Serviço coberto não gera pagamento/receita; pontuação é configurável
  (padrão 0) e não preenche o cartão de selos.
- Mensalidade paga gera uma única receita e reativa benefícios; atraso suspende;
  estorno cancela a receita e suspende; renovação gera nova competência.
- Snapshots do plano preservam o contrato após edições.

**Telas**
- Cliente: `/minha-conta/plano` (planos, uso, mensalidades, cancelamento).
- Profissional: `/painel/assinaturas` (receber, atrasar, estornar, renovar).
- Admin: `/admin/assinaturas` e `/admin/planos` (CRUD comercial).
- Conclusão do atendimento permite consumir a assinatura.

### Módulos F e G — Relatórios, dashboards e acabamento ✅

- `/painel/relatorios` e `/admin/relatorios`: produção por profissional,
  receita paga, ticket médio, ocupação, cancelamentos/faltas, receita por
  serviço, fidelidade, loja e assinaturas, com períodos de 30/90 dias.
- Dashboard do painel ganhou pendências (pedidos, resgates, inadimplência,
  lançamentos, benefícios) e faturamento passa a considerar receita paga.
- Admin ganhou indicadores de pedidos, assinaturas e resgates.
- Hub do cliente reúne fidelidade, cartão, recompensas, loja, pedidos e plano.
- Comissão permanece apenas como campo preparatório em `professionals`.

**Testes finais**
- **161 testes automatizados** (15 arquivos).
- Fluxos HTTP: equipe 23, fidelidade 13, pedidos/estoque 14, assinaturas 13.
- `typecheck` e `build` limpos.
