# Etapa 2 — Fundação (concluída)

Data: 2026-12-09
Banco: PostgreSQL 18 local (dev) · Neon/PostgreSQL (produção)

---

## O que foi implementado

### Autenticação
- Cadastro de cliente com transação única (usuário + perfil + papel + auditoria).
- Login com proteção contra força bruta (8 falhas / 15 min por e-mail).
- Logout que **revoga a sessão no banco** (não apenas apaga o cookie).
- Recuperação de senha: token de 32 bytes, hash no banco, 30 min, uso único,
  resposta genérica para não enumerar contas.

### Segurança de senha
- **Argon2id** com parâmetros OWASP: `m=19456 KiB, t=2, p=1, outputLen=32`.
- Hash de 97 caracteres, formato `$argon2id$v=19$m=19456,t=2,p=1$...`.
- Verificação em tempo constante também quando o e-mail não existe
  (usa hash descartável para igualar o tempo de resposta).
- Nenhuma senha em texto no banco (verificado por query direta).

### Sessão
- Token opaco de 32 bytes em cookie `HttpOnly; SameSite=Lax`.
- No banco só o **SHA-256** do token: vazamento do banco não permite sequestrar sessão.
- Expiração absoluta (30 dias) + inatividade deslizante (12 h staff / 7 dias cliente).
- `sessionVersion` incrementado em troca de senha/reset, invalidando sessões antigas.

### Autorização (RBAC)
- 26 permissões granulares, 3 papéis (`CLIENT`, `PROFESSIONAL`, `ADMIN`), relação N:N.
- Permissões derivadas da união dos papéis do usuário.
- Duas famílias de guard:
  - `requirePermission` (API) → lança `AppError` → JSON com status correto.
  - `requirePagePermission` (Server Component) → redireciona (sem 500).
- O `proxy.ts` faz apenas redirect de UX; a checagem real é sempre no servidor.

### Banco de dados
- 20 tabelas, UUID como PK, `timestamptz(3)` em todas as datas.
- Dinheiro em `Int` de centavos; quantidades em `Decimal(12,3)`.
- **Constraint anti-overbooking**:
  ```sql
  EXCLUDE USING gist (
    professional_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE status IN ('PENDING','CONFIRMED','IN_PROGRESS');
  ```
- Checks de integridade: preço ≥ 0, duração > 0, `ends_at > starts_at`,
  estoque ≥ 0, movimento ≠ 0, singleton de configuração.
- Índice único case-insensitive de e-mail (`lower(email)`).

### Auditoria
- Gravada **na mesma transação** da mutação.
- Campos sensíveis (hash, token, senha) bloqueados na sanitização.
- `before`/`after` apenas com campos alterados.

### Interface
- Identidade visual: carvão profundo + latão + creme; Playfair Display + Inter.
- Landing, login, cadastro, recuperação, redefinição, troca de senha.
- Painel do profissional e painel administrativo com navegação responsiva.
- Componentes de UI próprios (button, input, field, card/alert).

---

## Resultados dos testes

| Suíte | Testes | Resultado |
|---|---|---|
| Unitários — dinheiro | 11 | ✅ |
| Unitários — fuso horário | 14 | ✅ |
| Unitários — RBAC | 9 | ✅ |
| Integração — concorrência e constraints | 9 | ✅ |
| Fluxo HTTP de autenticação | 19 | ✅ |
| **Total** | **62 verificações** | **✅** |

### Destaque: teste de concorrência real

Dez criações simultâneas para o mesmo slot, mesmo profissional:

```
sucessos: 1
conflitos: 9
registros no banco: 1
```

Isso prova que a garantia **não depende do código JavaScript**.

---

## Bugs encontrados e corrigidos durante a validação

1. **500 em páginas protegidas.** Guards lançavam exceção em Server Components,
   gerando erro interno em vez de redirect. Separadas as variantes de API e página.
2. **Loop de troca de senha.** A própria página `/trocar-senha` era bloqueada pelo
   guard. Adicionada a opção `allowPendingPasswordChange`.
3. **Validação de e-mail quebrando o build.** `getEnv()` fazia a checagem de
   produção no carregamento do módulo. Movida para `assertMailConfigured()`,
   chamada apenas no envio.
4. **`server-only` quebrando scripts CLI.** Guard incompatível com execução via
   `tsx` fora do bundler. Removido dos módulos compartilhados com scripts.
5. **`const enum` do Argon2.** Bloqueado por `isolatedModules`. Substituído pelo
   valor numérico documentado (`Argon2id = 2`).

---

## Arquivos criados

**Configuração**
- `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`
- `.gitignore`, `.env.example`, `.env` (local, não versionado)
- `prisma.config.ts`, `vitest.config.ts`, `README.md`

**Banco**
- `prisma/schema.prisma`
- `prisma/migrations/20261209132526_init/migration.sql`
- `prisma/seed/reference.ts`, `prisma/seed/demo.ts`, `prisma/seed/run.ts`

**Domínio (puro)**
- `src/domain/money.ts`, `src/domain/time.ts`, `src/domain/permissions.ts`

**Servidor**
- `src/lib/env.ts`, `src/lib/errors.ts`, `src/lib/utils.ts`
- `src/lib/validations/auth.ts`
- `src/server/db/client.ts`
- `src/server/auth/password.ts`, `tokens.ts`, `session.ts`, `guards.ts`
- `src/server/audit/log.ts`
- `src/server/http/responses.ts`
- `src/server/services/auth-service.ts`, `admin-bootstrap.ts`

**API**
- `src/app/api/v1/auth/{register,login,logout,forgot-password,reset-password}/route.ts`
- `src/app/api/v1/me/route.ts`, `src/app/api/v1/me/password/route.ts`
- `src/app/api/v1/health/route.ts`

**Interface**
- `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`
- `src/app/(auth)/{login,cadastro,esqueci-senha,redefinir-senha,trocar-senha}/page.tsx`
- `src/app/(client)/minha-conta/page.tsx`
- `src/app/(staff)/painel/{layout.tsx,page.tsx}`
- `src/app/(admin)/admin/{layout.tsx,page.tsx}`
- `src/app/(public)/{termos,privacidade}/page.tsx`
- `src/components/ui/{button,input,field,card}.tsx`
- `src/components/forms/{login,register,forgot-password,reset-password,change-password}-form.tsx`
- `src/components/layout/logout-button.tsx`
- `src/proxy.ts`

**Scripts e testes**
- `scripts/create-admin.ts`, `scripts/test-auth-flow.ps1`
- `tests/unit/{money,time,permissions}.test.ts`
- `tests/integration/appointment-overlap.test.ts`

**Documentação**
- `docs/01-arquitetura-e-modelagem.md`, `docs/02-etapa-2-fundacao.md`

---

## Como validar rapidamente

```bash
npm install
npm run db:migrate
npm run db:seed
npm run admin:create -- --email seu@email.com
npm run dev
```

Em outro terminal:

```bash
npm test                                  # 43 testes
powershell -File scripts/test-auth-flow.ps1   # 19 verificações HTTP
```

---

## Pendências conhecidas (não bloqueiam a Etapa 3)

- Envio real de e-mail. Em dev o link aparece no log; em produção
  `MAIL_PROVIDER` é obrigatório (checagem já implementada).
- Páginas de termos e privacidade são preliminares (revisão jurídica).
- `npm run db:seed -- --demo` cria dados fictícios explicitamente locais,
  bloqueado em produção.

---

## Próxima etapa (3) — Agendamento

1. Catálogo público de serviços (somente ativos, com preço e duração).
2. Motor de disponibilidade em `src/domain/availability.ts` (puro e testável).
3. Endpoint `GET /api/v1/availability` com slots calculados no servidor.
4. Criação de agendamento em transação com `SELECT ... FOR UPDATE`.
5. Cancelamento e reagendamento preservando histórico.
6. Agenda do profissional (dia / semana / mês).

Critério de aceite: duas requisições simultâneas no mesmo slot → uma 201 e uma 409,
comprovado por teste de integração contra PostgreSQL real.
