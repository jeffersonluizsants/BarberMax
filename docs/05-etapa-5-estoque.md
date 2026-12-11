# Etapa 5 — Estoque (concluída)

Data: 2026-12-10
Depende de: Etapas 2, 3 e 4

---

## O que foi implementado

### Cadastro de produtos
- SKU único, nome, categoria, descrição, unidade (UN/ML/L/KG/G), fornecedor.
- Estoque mínimo, custo unitário e preço de venda.
- **Estoque inicial entra como movimentação** (`PURCHASE_IN`), nunca como saldo
  "mágico" no cadastro. Assim o ledger fecha desde o primeiro dia.
- Interruptor de controle de estoque: itens sem saldo (ex.: serviço terceirizado)
  não geram alerta.
- Exclusão: com movimentações, apenas desativa; sem movimentações, soft delete.

### Movimentações (ledger append-only)
| Tipo | Efeito | Uso |
|---|---|---|
| `PURCHASE_IN` | + | Compra de fornecedor |
| `SALE_OUT` | − | Venda ao cliente |
| `LOSS` | − | Perda ou avaria (motivo obrigatório) |
| `RETURN` | + | Devolução |
| `ADJUSTMENT` | ± | Inventário — informa a contagem, o sistema calcula a diferença (motivo obrigatório) |
| `SERVICE_OUT` | − | Consumo automático na conclusão do atendimento |

Cada movimento grava produto, tipo, delta assinado, custo unitário, motivo,
responsável e vínculo ao atendimento quando aplicável.

**Nunca há UPDATE de quantidade nem DELETE de movimento.** Correção = movimento
compensatório.

### Baixa automática na conclusão
A conclusão do atendimento executa, **na mesma transação** que muda o status:

1. carrega os serviços do atendimento com `autoConsumeStock = true`;
2. soma o consumo de todos os itens (dois serviços que usam o mesmo produto
   **somam**, não sobrescrevem);
3. desconta com `UPDATE ... WHERE currentStock >= quantidade`;
4. grava `SERVICE_OUT` vinculado ao atendimento;
5. se faltar saldo, **aborta tudo** — o status volta a CONFIRMED e nada é
   descontado.

Se o profissional cancelar ou não comparecer, não há baixa.

### Alertas e indicadores
- Alerta de estoque baixo (`currentStock <= minStock`) por produto.
- Cartões: produtos ativos, valor estimado (custo × saldo), itens abaixo do mínimo.
- Filtro "só estoque baixo" na listagem.

### Relatórios
- **Produtos mais usados**: soma de `SERVICE_OUT` no período, com custo estimado.
- **Produtos mais vendidos**: soma de `SALE_OUT` no período.
- **Conciliação**: compara o cache `currentStock` com a soma do ledger e reporta
  divergências. Não corrige sozinho — corrigir exige decisão humana.

---

## Decisões de negócio documentadas

### Ledger é a verdade, saldo é cache
`stock_movements` é imutável e auditável. `products.currentStock` existe apenas
para leitura rápida e é atualizado na mesma transação. A conciliação existe para
provar que os dois nunca divergem.

### Saldo negativo é impossível
Três camadas:
1. validação no serviço, com mensagem clara;
2. `UPDATE ... WHERE currentStock >= quantidade` (atômico, resiste a concorrência);
3. `CHECK (current_stock >= 0)` no banco.

### Ajuste informa a contagem, não a diferença
Pedir "quantos você contou?" é mais intuitivo e menos sujeito a erro do que pedir
"qual a diferença?". O sistema calcula o delta e registra o motivo.

### Consumo exige configuração explícita por serviço
Só serviços com `autoConsumeStock = true` dão baixa. Isso evita descontar produto
por engano quando o serviço apenas usa um item compartilhado (ex.: a cadeira).

### Falta de estoque bloqueia a conclusão
Preferimos bloquear a concluir com número errado. A mensagem aponta o produto e
orienta o ajuste. Concluir com estoque negativo silencioso corromperia todos os
relatórios seguintes.

---

## Resultados dos testes

| Suíte | Testes | Resultado |
|---|---|---|
| Unitários — agregação de consumo | 6 | ✅ |
| Integração — fluxo de estoque | 5 | ✅ |
| Unitários — calendário | 13 | ✅ |
| Unitários — validações | 23 | ✅ |
| Unitários — disponibilidade | 30 | ✅ |
| Unitários — dinheiro / fuso / RBAC | 34 | ✅ |
| Integração — ciclo de vida do serviço | 6 | ✅ |
| Integração — concorrência e constraints | 9 | ✅ |
| Integração — integridade de fuso | 3 | ✅ |
| **Total automatizado** | **129** | **✅** |
| Fluxo HTTP do estoque | 24 | ✅ |

### Casos cobertos no teste de integração
- Dois serviços que consomem o mesmo produto somam (1 + 2 = 3 lâminas).
- Consumo fracionário em ml preservado.
- Falta de saldo aborta **todos** os descontos (rollback completo).
- `UPDATE` condicional nunca deixa saldo negativo.
- Movimento `SERVICE_OUT` fica vinculado ao atendimento.

### Fluxo HTTP validado (24 verificações)
Cadastro com estoque inicial, SKU duplicado, entrada, saída maior que o saldo,
ajuste sem motivo, ajuste corrigindo saldo, permissões (cliente 403),
conclusão descontando 2 unidades, baixa vinculada ao atendimento, conclusão
duplicada sem desconto duplo, conclusão sem saldo bloqueada com rollback,
relatórios, conciliação e exclusão protegida.

### Verificação ponta a ponta
```
Lâmina ANTES: 49 UN
Status após conclusão: COMPLETED
Lâmina DEPOIS: 48 UN
Relatório mais usados: Lâmina descartável = 2 UN
```

---

## Arquivos criados

**Domínio**
- `src/domain/stock.ts` — agregação de consumo, delta assinado, valor de estoque

**Validações**
- `src/lib/validations/stock.ts`

**Serviços**
- `src/server/services/stock-service.ts`

**API**
- `src/app/api/v1/admin/products/route.ts`
- `src/app/api/v1/admin/products/[id]/route.ts`
- `src/app/api/v1/admin/stock/movements/route.ts`
- `src/app/api/v1/admin/stock/reports/route.ts`

**Interface**
- `src/components/staff/stock-manager.tsx`
- `src/app/(staff)/painel/estoque/page.tsx`

**Testes**
- `tests/unit/stock-aggregation.test.ts`
- `tests/integration/stock-flow.test.ts`
- `scripts/test-stock-flow.ps1`
- `scripts/verify-stock-e2e.ps1`

**Modificados**
- `src/server/services/appointment-service.ts` — baixa de estoque na conclusão
- `src/app/api/v1/admin/availability/route.ts` — suporte a `dates=true`
- `prisma/seed/demo.ts` — 5 produtos e vínculo de consumo
- `prisma/seed/demo.ts` — Barba → lâmina; Corte → pomada

---

## Pendências conhecidas

- **Venda de produto (SALE_OUT) ainda não gera receita**: o lançamento financeiro
  entra na Etapa 6. Hoje a venda baixa o estoque, mas não aparece no caixa.
- **Custo médio não é recalculado**: o custo do produto é o informado no cadastro.
  Entradas com custo diferente não alteram o custo médio — funcionalidade de
  custeio mais sofisticado fica para depois, se necessária.
- **Relatórios usam janela fixa de 30 dias** na tela; a API aceita `from`/`to`.
  Seletor de período entra na Etapa 6 junto com o financeiro.
- **Sem exportação** (CSV) dos relatórios de estoque.

---

## Próxima etapa (6) — Financeiro

1. Receitas: serviço concluído + pagamento, venda de produto, outras entradas.
2. Despesas com vencimento, pagamento e status.
3. Indicadores: faturamento dia/semana/mês/ano, a receber, despesas, lucro
   estimado, ticket médio.
4. Gráficos e comparativos.
5. Fluxo de caixa e receita por forma de pagamento.
6. Regras anti-duplicidade (uma receita por pagamento).

Critério de aceite: concluir o mesmo atendimento duas vezes não duplica receita,
e lucro = receitas pagas − despesas pagas.
