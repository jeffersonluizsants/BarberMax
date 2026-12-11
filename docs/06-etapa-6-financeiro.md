# Etapa 6 — Financeiro (concluída)

Data: 2026-12-10
Depende de: Etapas 2 a 5

---

## O que foi implementado

### Receita automática
- **Conclusão de atendimento** cria `payment` + lançamento no caixa, na mesma transação.
- Forma de pagamento e "recebido agora" são escolhidos no momento de concluir.
- Se não foi pago, o lançamento nasce **PENDING** e aparece em "A receber".
- **Venda de produto** (`SALE_OUT`) gera receita usando o preço de venda cadastrado.
- Receita manual para entradas que não vêm de atendimento nem de produto.

### Despesas
- Descrição, categoria, valor, vencimento, pagamento, status, forma e fornecedor.
- Despesa pendente sem vencimento é rejeitada (não dá para cobrar o que não vence).
- "Baixar" quita a despesa e move o valor de "a pagar" para "pago".
- Despesa vencida e não paga aparece sinalizada na listagem.

### Indicadores
- Faturamento do **dia**, **semana**, **mês** e **ano**.
- Recebido no período, **a receber**, despesas pagas, **a pagar**.
- **Lucro estimado** = receitas pagas − despesas pagas (regime de caixa).
- **Ticket médio** = recebido ÷ atendimentos concluídos.
- Comparação com o mês anterior (percentual).
- Receita por forma de pagamento, com barra proporcional.

### Gráficos e listagem
- Série diária de receitas × despesas (Recharts, área empilhada visualmente).
- Lançamentos com filtro por tipo, status, data e categoria.
- Cancelamento com motivo obrigatório — nunca apaga o registro.

### Regras anti-duplicidade (testadas no banco)
1. `payments.appointmentId` é **UNIQUE** → um pagamento por atendimento.
2. `financial_transactions.paymentId` é **UNIQUE** → uma receita por pagamento.
3. A transição de status é guardada → concluir duas vezes retorna 409 e **não**
   cria segunda receita.

---

## Decisões de negócio documentadas

### Agendamento criado não é receita
Faturamento só existe com atendimento **COMPLETED** e pagamento **PAID**.
Isso evita o erro clássico de somar a agenda inteira como se fosse caixa.

### Receita pendente é lançamento, não só intenção
Concluir sem pagamento cria o lançamento com status PENDING. Sem isso o valor
sumiria do financeiro e o "a receber" ficaria sempre zerado — foi exatamente o
bug que o teste encontrou.

### Cancelar preserva
Cancelamento muda o status para CANCELED, grava motivo e data, e (se havia
pagamento) marca o pagamento como cancelado. O valor continua no histórico,
fora dos totais. Nunca há `DELETE` em lançamento financeiro.

### Período é o dia local
Os limites usam `America/Bahia`. Um pagamento às 22:30 pertence ao dia local,
mesmo sendo 01:30 UTC do dia seguinte.

### Fuso da sessão PostgreSQL em UTC
Já corrigido na Etapa 3, mas é o que garante que `paid_at` seja comparado
corretamente com as janelas calculadas.

---

## Resultados dos testes

| Suíte | Testes | Resultado |
|---|---|---|
| Unitários — período financeiro | 7 | ✅ |
| Integração — fluxo financeiro | 7 | ✅ |
| Unitários — agregação de estoque | 6 | ✅ |
| Integração — fluxo de estoque | 5 | ✅ |
| Unitários — calendário / validações / disponibilidade / dinheiro / fuso / RBAC | 89 | ✅ |
| Integração — ciclo de serviço / concorrência / fuso | 18 | ✅ |
| **Total automatizado** | **143** | **✅** |
| Fluxo HTTP financeiro | 22 | ✅ |

### Casos cobertos no teste de integração
- Conclusão cria exatamente 1 pagamento e 1 receita.
- Concluir duas vezes falha na guarda e não duplica.
- Banco recusa segundo pagamento para o mesmo atendimento.
- Banco recusa segunda receita para o mesmo pagamento.
- Receita pendente não entra no faturamento pago.
- Cancelar preserva valor e grava motivo.

### Fluxo HTTP validado (22 verificações)
Receita na conclusão, faturamento somando corretamente, receita nos lançamentos,
conclusão duplicada sem duplicar receita, conclusão sem pagamento em "a receber",
despesa pendente, baixa de despesa, validações (sem vencimento, valor zero),
lucro = recebido − despesas, ticket médio, série, receita por método, período
anual, cancelamento com motivo, e isolamento de permissões.

---

## Bug encontrado e corrigido

### "A receber" não somava atendimentos concluídos sem pagamento
**Sintoma:** concluir com `markPaid: false` criava o `payment` PENDING, mas
**não** criava `financial_transaction`. Resultado: o valor não aparecia em
"A receber" e desaparecia do financeiro.

**Correção:** o lançamento agora é criado sempre, com status PAID ou PENDING.
Baixar um lançamento pendente também sincroniza o `payment` vinculado.

### `localToUtc` ignorava segundos
**Sintoma:** `"23:59:59"` virava `23:59:00`, então o fim do período excluía os
últimos 59 segundos do dia. Um pagamento às 23:59:30 ficaria fora do relatório.

**Correção:** a função passou a respeitar segundos opcionais, com teste de
regressão em `tests/unit/finance-period.test.ts`.

### Codificação de arquivo corrompida
Um comando de shell reescreveu `finance-service.ts` em codificação errada
(mojibake + bytes NUL). Detectado pelo TypeScript (`File appears to be binary`)
e corrigido reescrevendo o arquivo com UTF-8 correto. Lição: usar as ferramentas
de edição para arquivos com acento, não `Set-Content`.

---

## Arquivos criados

**Domínio**
- `src/domain/finance.ts` — períodos, série diária, variação percentual

**Validações**
- `src/lib/validations/finance.ts` — receita, despesa, pagamento, métodos

**Serviços**
- `src/server/services/finance-service.ts`

**API**
- `src/app/api/v1/admin/finance/summary/route.ts`
- `src/app/api/v1/admin/finance/transactions/route.ts`
- `src/app/api/v1/admin/finance/transactions/[id]/route.ts`

**Interface**
- `src/components/staff/finance-dashboard.tsx`
- `src/app/(staff)/painel/financeiro/page.tsx`

**Testes**
- `tests/unit/finance-period.test.ts`
- `tests/integration/finance-flow.test.ts`
- `scripts/test-finance-flow.ps1`

**Modificados**
- `src/server/services/appointment-service.ts` — receita na conclusão
- `src/server/services/stock-service.ts` — receita na venda de produto
- `src/app/api/v1/admin/appointments/[id]/transition/route.ts` — aceita `payment`
- `src/components/staff/agenda-board.tsx` — modal de conclusão com pagamento
- `src/domain/time.ts` — `localToUtc` respeita segundos
- `prisma/seed/demo.ts` — atendimentos com receita e despesas de demonstração

---

## Pendências conhecidas

- **Exportação CSV** dos relatórios ainda não existe.
- **Receita por serviço** está implementada no serviço (`getRevenueByService`),
  mas ainda não tem tela dedicada.
- **Comparativo de 12 meses** aparece só como percentual do mês anterior.
- **Estorno parcial** não é suportado: cancelamento é tudo-ou-nada.

---

## Próxima etapa (7) — Administração master

1. Gestão de usuários: listar, criar, editar, desativar e reativar.
2. Gestão de permissões com trilha de auditoria.
3. Visão global: agendamentos, financeiro e estoque de qualquer perfil.
4. Consulta de auditoria com filtros por ator, entidade e período.
5. Tela de anonimização LGPD.
6. Indicadores da plataforma e ocorrências.

Critério de aceite: profissional recebe 403 em toda rota administrativa, e
qualquer ação sensível aparece na auditoria com autor, data e diff.
