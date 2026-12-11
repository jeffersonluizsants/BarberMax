# Etapa 8 — Testes e publicação (concluída)

Data: 2026-12-10
Depende de: Etapas 2 a 7

---

## O que foi implementado

### CI no GitHub Actions
- Job `quality` em cada push/PR para `main`:
  - sobe PostgreSQL 17 como serviço;
  - aplica migrations;
  - gera Prisma Client;
  - roda typecheck, testes (unitários + integração) e build.
- Job `migrate` separado, apenas na `main`, em environment `production` com
  `DIRECT_URL` como segredo — migrations nunca rodam em PR.

### Configuração de deploy
- `vercel.json` com região `gru1` (São Paulo), `maxDuration` de 30 s para APIs e
  cabeçalhos de segurança:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy` restritiva
  - `Strict-Transport-Security` (2 anos, includeSubDomains, preload)

### Documentação de operação
`docs/08-operacao-deploy.md` cobre:
- pré-requisitos e obtenção das connection strings;
- variáveis de ambiente obrigatórias;
- ordem do primeiro deploy (migrate → seed → admin);
- checklist de segurança, dados, LGPD e operação;
- backup e **restauração testada** (`pg_dump`/`pg_restore`);
- rotina de manutenção por frequência;
- regras de migration destrutiva em duas fases;
- tabela de diagnóstico rápido.

### Fechamento da lacuna de LGPD
- Tela **Admin → Privacidade** com busca de cliente e anonimização.
- Confirmação por digitação ("ANONIMIZAR") por ser ação irreversível.
- Teste de integração dedicado (6 casos) provando que dados pessoais somem e o
  histórico financeiro permanece.

---

## Resultados dos testes

| Verificação | Resultado |
|---|---|
| Testes automatizados | **149/149** |
| Fluxo HTTP de autenticação | 19/19 |
| Fluxo HTTP de agendamento | 24/24 |
| Fluxo HTTP de gestão | 28/28 |
| Fluxo HTTP de estoque | 24/24 |
| Fluxo HTTP financeiro | 22/22 |
| Fluxo HTTP administrativo | 19/19 |
| Typecheck | limpo |
| Build de produção | compilado |

Total: **149 testes automatizados + 136 verificações HTTP**.

### Suítes automatizadas
- `money` (11) — centavos, parsing, arredondamento
- `time` (14) — fuso, dia local, segundos
- `permissions` (9) — matriz RBAC e fronteiras
- `availability` (30) — motor de slots
- `calendar` (13) — semana, mês, navegação
- `validations-training` (23) — serviço, cliente, horários, config
- `stock-aggregation` (6) — soma de consumo
- `finance-period` (7) — janelas e virada de dia
- `appointment-overlap` (9) — concorrência e constraints
- `timezone-integrity` (3) — UTC no banco
- `service-lifecycle` (6) — exclusão e histórico
- `stock-flow` (5) — baixa automática e saldo insuficiente
- `finance-flow` (7) — anti-duplicidade de receita
- `lgpd-anonymization` (6) — anonimização preservando financeiro

---

## Testes que provam as regras de negócio críticas

| Regra | Como é provada |
|---|---|
| Sem overbooking | 10 INSERTs simultâneos no mesmo slot → 1 sucesso, 9 violações |
| Sem overbooking via HTTP | 8 clientes reais simultâneos → 1×201 e 7×409 (dev e produção) |
| Fuso correto | `16:45Z` enviado → `16:45Z` no banco; virada de dia local |
| Estoque nunca negativo | `UPDATE ... WHERE currentStock >= qtd` + CHECK + teste |
| Baixa só na conclusão | serviço com `autoConsumeStock` desconta; cancelado não |
| Sem receita duplicada | concluir 2× → 409 e receita única; UNIQUEs no banco |
| Lucro correto | receitas pagas − despesas pagas, verificado por API |
| Isolamento de perfis | cliente e profissional recebem 403/redirect em rotas alheias |
| LGPD | dados pessoais removidos, financeiro preservado |
| Auditoria | toda ação sensível com autor, data e antes/depois |

---

## Arquivos criados

**CI/CD**
- `.github/workflows/ci.yml`
- `vercel.json`

**LGPD**
- `src/components/admin/privacy-manager.tsx`
- `src/app/(admin)/admin/privacidade/page.tsx`
- `tests/integration/lgpd-anonymization.test.ts`

**Documentação**
- `docs/08-operacao-deploy.md`
- `docs/07-etapa-7-admin.md`
- `README.md` (revisado)

**Modificados**
- `src/app/(admin)/admin/layout.tsx` — item de menu Privacidade
- `scripts/test-auth-flow.ps1` — robusto ao estado da senha do admin

---

## O que falta para ir ao ar

Nada bloqueante no código. O que depende de você:

1. **Conta e projeto no Neon** (connection strings pooled e direta).
2. **Projeto na Vercel** com as variáveis de ambiente.
3. **Provedor de e-mail** (Resend ou SMTP) — obrigatório em produção.
4. **Revisão jurídica** dos termos e da política de privacidade.
5. **Dados reais** da barbearia (endereço, horários, serviços e produtos).
6. **Backup**: habilitar no provedor e testar o restore uma vez.

O passo a passo está em `docs/08-operacao-deploy.md`.
