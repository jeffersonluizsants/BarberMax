import { randomInt } from "node:crypto";
import { prisma } from "@/server/db/client";
import { hashPassword } from "@/server/auth/password";

/**
 * Criação do administrador master.
 *
 * Segurança:
 *  · não existe senha fixa no código-fonte;
 *  · se um ADMIN já existir, a operação é recusada (evita backdoor);
 *  · a senha é lida de env var ou gerada aleatoriamente e exibida UMA vez;
 *  · o usuário é criado com `mustChangePassword = true`;
 *  · tudo em transação com auditoria.
 *
 * Uso:
 *   npm run admin:create                     (senha aleatória, exibida uma vez)
 *   ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run admin:create
 */

const PASSWORD_ALPHABET =
  "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*";

function generateStrongPassword(length = 20): string {
  let result = "";
  for (let i = 0; i < length; i += 1) {
    result += PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)];
  }
  return result;
}

function assertPasswordStrength(password: string): void {
  if (password.length < 12) {
    throw new Error("A senha do administrador deve ter pelo menos 12 caracteres.");
  }
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    throw new Error("A senha deve conter letras e números.");
  }
}

export type CreateAdminResult = {
  email: string;
  generatedPassword: string | null;
};

export async function createAdmin(options?: {
  email?: string;
  name?: string;
  password?: string;
}): Promise<CreateAdminResult> {
  const email = (options?.email ?? process.env.ADMIN_EMAIL ?? "")
    .trim()
    .toLowerCase();

  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error(
      "Informe um e-mail válido em ADMIN_EMAIL (ou execute com --email).",
    );
  }

  const existingAdmins = await prisma.userRole.count({
    where: { role: { code: "ADMIN" } },
  });

  if (existingAdmins > 0) {
    throw new Error(
      "Já existe um administrador cadastrado. Por segurança, este script não cria outro. " +
        "Use o painel administrativo para conceder o papel a outro usuário.",
    );
  }

  const existingUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (existingUser) {
    throw new Error(
      "Já existe um usuário com este e-mail. Escolha outro endereço para o administrador master.",
    );
  }

  const providedPassword = options?.password ?? process.env.ADMIN_PASSWORD;
  const password = providedPassword ?? generateStrongPassword();
  assertPasswordStrength(password);

  const passwordHash = await hashPassword(password);

  const adminRole = await prisma.role.findUnique({
    where: { code: "ADMIN" },
    select: { id: true },
  });

  if (!adminRole) {
    throw new Error(
      "Papel ADMIN não encontrado. Execute `npm run db:seed` antes de criar o administrador.",
    );
  }

  const name = options?.name ?? process.env.ADMIN_NAME ?? "Administrador Master";

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email,
        name,
        passwordHash,
        status: "ACTIVE",
        mustChangePassword: true,
        roles: { create: { roleId: adminRole.id } },
      },
      select: { id: true, email: true },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: user.id,
        actorRole: "ADMIN",
        action: "user.admin_bootstrap",
        entity: "user",
        entityId: user.id,
        after: { email: user.email, mustChangePassword: true },
      },
    });

    return user;
  });

  return {
    email: created.email,
    generatedPassword: providedPassword ? null : password,
  };
}
