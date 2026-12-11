# Operação — deploy, backup e segurança

Documento prático para publicar e manter o BarberMax em produção.

---

## 1. Pré-requisitos

| Item | Onde obter |
|---|---|
| Conta Vercel | vercel.com |
| Banco PostgreSQL | Neon (recomendado), Prisma Postgres ou Supabase |
| Repositório GitHub | `git remote add origin …` |
| Provedor de e-mail | Resend (recomendado) ou SMTP |

---

## 2. Banco de dados

1. Crie o projeto no provedor.
2. Copie **duas** connection strings:
   - **Pooled** (com `-pooler` no host na Neon) → `DATABASE_URL`
   - **Direta** → `DIRECT_URL` (usada apenas por migrations)
3. A extensão `btree_gist` é criada pela primeira migration. Se o provedor exigir
   habilitação manual de extensões, habilite antes do primeiro deploy.

---

## 3. Variáveis de ambiente na Vercel

| Variável | Obrigatória | Observação |
|---|---|---|
| `DATABASE_URL` | ✅ | pooled |
| `DIRECT_URL` | ✅ | direta |
| `AUTH_SECRET` | ✅ | mínimo 32 caracteres; gere com `openssl rand -base64 32` |
| `APP_URL` | ✅ | URL pública, ex.: `https://barbermax.vercel.app` |
| `APP_TIMEZONE` | ✅ | `America/Bahia` |
| `APP_CURRENCY` | ✅ | `BRL` |
| `MAIL_PROVIDER` | ✅ em produção | `resend` ou `smtp` |
| `RESEND_API_KEY` | se `resend` | |
| `MAIL_FROM` | se `resend`/`smtp` | ex.: `BarberMax <nao-responda@dominio>` |

> O app **falha explicitamente** ao tentar enviar e-mail em produção sem
> `MAIL_PROVIDER` configurado. Isso é intencional: melhor erro claro do que
> usuário sem conseguir redefinir a senha.

---

## 4. Primeiro deploy

```bash
# 1. migrations (nunca `migrate dev` em produção)
npx prisma migrate deploy

# 2. dados de referência: papéis, permissões, categorias, configurações
npm run db:seed

# 3. administrador master (senha gerada, exibida uma vez)
npm run admin:create -- --email seu@email.com
```

Os passos 1–3 rodam **localmente** apontando para o banco de produção
(`DIRECT_URL`). O deploy da Vercel já executa `prisma generate && next build`.

O workflow de CI aplica migrations automaticamente na `main` quando o segredo
`DIRECT_URL` estiver configurado no environment `production` do GitHub.

---

## 5. Checklist antes de abrir ao público

### Segurança
- [ ] `AUTH_SECRET` aleatório e exclusivo de produção
- [ ] `.env` fora do repositório (verificar `git status`)
- [ ] `MAIL_PROVIDER` configurado e testado
- [ ] Cookies com `Secure` e `__Host-` (automático em produção)
- [ ] Cabeçalhos de segurança ativos (`vercel.json`)
- [ ] Admin master criado e senha inicial trocada
- [ ] Nenhuma conta de teste ativa (`cliente@demo.local`, `profissional@demo.local`)

### Dados
- [ ] `db:seed` de referência executado (sem `--demo`)
- [ ] Configurações da barbearia preenchidas (endereço, telefone, horários)
- [ ] Serviços reais cadastrados e vinculados a profissionais
- [ ] Produtos de estoque cadastrados (se for usar baixa automática)

### LGPD
- [ ] Política de privacidade revisada juridicamente
- [ ] Termos de uso revisados
- [ ] Canal de contato do titular publicado
- [ ] Processo de anonimização conhecido (Admin → Privacidade)

### Operação
- [ ] Backup automático do provedor habilitado
- [ ] Procedimento de restore testado
- [ ] Monitoramento de erros configurado

---

## 6. Backup e restauração

### Neon (recomendado)

- **Free**: histórico de 6 h, sem snapshot agendado.
- **Launch (~$15/mês)**: restore point-in-time de 7 dias + snapshots.

Backup manual antes de operações sensíveis:

```bash
pg_dump "$DIRECT_URL" --no-owner --no-acl -Fc -f backup-$(date +%F).dump
```

Restauração em um banco novo:

```bash
createdb barbermax_restore
pg_restore --no-owner --no-acl -d barbermax_restore backup-2026-12-10.dump
npx prisma migrate status   # confirma que o schema está em dia
```

**Teste o restore pelo menos uma vez.** Backup que nunca foi restaurado é
suposição, não garantia.

---

## 7. Rotina de manutenção

| Frequência | Tarefa |
|---|---|
| Diária | Conferir alertas de estoque e despesas vencidas |
| Semanal | Revisar auditoria (`/admin/auditoria`) para ações atípicas |
| Mensal | Conciliação de estoque (aba Relatórios) e fechamento financeiro |
| Trimestral | Testar restore de backup |
| Ao atualizar dependências | Rodar `npm test` e `npm run build` antes do deploy |

---

## 8. Migrations: regras

1. **Nunca** `prisma migrate dev` em produção.
2. Migration destrutiva em duas fases:
   - release A: adiciona coluna nova, código grava nos dois lugares;
   - release B: remove a antiga, depois de validar.
3. Antes de `migrate deploy`, faça um snapshot/backup.
4. Constraints manuais (como o `EXCLUDE` anti-overbooking) vivem em SQL na
   migration — não são recriadas pelo `prisma db push`.

---

## 9. Diagnóstico rápido

| Sintoma | Verificar |
|---|---|
| 500 ao abrir qualquer página | `DATABASE_URL`, logs da Vercel |
| "É necessário trocar a senha" em loop | rota `/trocar-senha` e `mustChangePassword` |
| Horários deslocados | `options: "-c timezone=UTC"` no adapter (ver Etapa 3) |
| Estoque não baixa | `autoConsumeStock` do serviço e produtos vinculados |
| Faturamento zerado | pagamento `PAID` + `paid_at` no período (regra de caixa) |
| Login falha após criar usuário | senha temporária não foi alterada no primeiro acesso |
