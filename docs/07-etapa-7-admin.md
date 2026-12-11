# Etapa 7 — Administração master (concluída)

Data: 2026-12-10
Depende de: Etapas 2 a 6

---

## O que foi implementado

### Gestão de usuários
- Listagem com busca e filtro por papel.
- Criação com **senha temporária gerada** e exibida uma única vez.
- Edição de nome, e-mail e telefone.
- Ativação, desativação e suspensão.
- Redefinição de senha administrativa (também com senha temporária única).
- Alteração de papéis (Cliente / Profissional / Administrador).

### Proteções de segurança
| Regra | Comportamento |
|---|---|
| Último admin ativo | Não pode ser desativado |
| Último admin | Não pode perder o papel ADMIN |
| Própria conta | Não pode ser desativada pelo próprio admin |
| Próprio papel ADMIN | Não pode ser removido por si mesmo |
| Desativação | Revoga todas as sessões e incrementa `sessionVersion` |
| Mudança de papel | Invalida sessões para recarregar permissões |
| Senha | Gerada, hasheada (Argon2id) e exibida uma vez; nunca lida |
| Auditoria | Nunca contém senha, hash ou token |

### Indicadores da plataforma
- Usuários totais, ativos, admins e profissionais.
- Clientes, atendimentos (total, concluídos, em aberto).
- Recebido e pendente no financeiro.
- Produtos e alertas de estoque mínimo.
- Ações de auditoria nas últimas 24h.

### Auditoria
- Listagem com filtro por ação, entidade e período.
- Detalhe com **antes × depois** em JSON, autor, papel, IP e data.
- Entidades disponíveis para filtro vêm do próprio histórico.
- Registros imutáveis: o `AuditLog` não tem rota de edição nem exclusão.

### Separação de perfis
- Profissional recebe **403** em `/api/v1/admin/users`, `/api/v1/admin/audit` e
  `/api/v1/admin/overview`.
- Profissional é redirecionado ao abrir `/admin/*` no navegador.
- O admin acessa os módulos operacionais (financeiro, estoque, agenda) porque
  tem todas as permissões — mas as regras de negócio continuam valendo para ele.

---

## Bug crítico encontrado e corrigido

### Usuário com troca de senha pendente não conseguia trocar a senha

**Sintoma:** ao criar um usuário (ou ao criar o admin master), o primeiro login
redirecionava para `/trocar-senha`, mas a API de troca respondia **403**. O
usuário ficava permanentemente preso: não podia usar o sistema nem trocar a
senha que o liberaria.

**Causa:** `requireAuth()` bloqueia qualquer ação quando `mustChangePassword`
é verdadeiro — inclusive a própria rota de troca de senha.

**Correção:** criada `requireAuthAllowingPasswordChange()`, usada **exclusivamente**
pela rota `POST /api/v1/me/password`. O bloqueio continua valendo para todo o
resto do sistema.

**Verificação:** troca de senha do admin master executada com sucesso e novo
login confirmado com `mustChangePassword = false`.

---

## Resultados dos testes

| Suíte | Testes | Resultado |
|---|---|---|
| Automatizados (unitários + integração) | 143 | ✅ |
| Fluxo HTTP administrativo | 19 | ✅ |
| Typecheck e build | — | ✅ |

### Fluxo HTTP validado (19 verificações)
Criação de usuário com senha temporária, exigência de troca no primeiro login,
e-mail duplicado, listagem, desativação revogando acesso, reativação, proteção do
último admin, proteção do próprio papel, 403 para profissional em usuários e
auditoria, ausência de hash/senha na auditoria, registro de criação e de mudança
de status com antes/depois, filtro por entidade, overview e páginas.

---

## Arquivos criados

**Validações**
- `src/lib/validations/admin.ts`

**Serviços**
- `src/server/services/user-admin-service.ts`

**API**
- `src/app/api/v1/admin/users/route.ts`
- `src/app/api/v1/admin/users/[id]/route.ts`
- `src/app/api/v1/admin/audit/route.ts`
- `src/app/api/v1/admin/overview/route.ts`

**Interface**
- `src/components/admin/users-manager.tsx`
- `src/components/admin/audit-viewer.tsx`
- `src/app/(admin)/admin/page.tsx` (reescrita com dados reais)
- `src/app/(admin)/admin/usuarios/page.tsx`
- `src/app/(admin)/admin/auditoria/page.tsx`

**Testes**
- `scripts/test-admin-flow.ps1`

**Modificados**
- `src/server/auth/guards.ts` — `requireAuthAllowingPasswordChange`
- `src/app/api/v1/me/password/route.ts` — usa a variante permissiva
- `src/app/(admin)/admin/layout.tsx` — navegação correta

---

## Pendências conhecidas

- **Tela de anonimização LGPD**: a API existe (`DELETE /admin/customers/[id]`,
  permissão `users:deactivate`), mas falta o botão na ficha do cliente.
- **Monitoramento de erros**: o card "ocorrências" está preparado no overview,
  mas ainda não há captura de exceções em tabela própria (Sentry entra na Etapa 8).
- **Permissões granulares por usuário**: hoje o controle é por papel; conceder
  permissão individual extra é evolução futura.

---

## Próxima etapa (8) — Testes e publicação

1. CI no GitHub Actions: typecheck, testes e build em cada push.
2. Configuração de deploy na Vercel (região, env vars, migrate deploy).
3. Checklist de segurança e LGPD.
4. Backup e restauração documentados.
5. Revisão final de acessibilidade e responsividade.
