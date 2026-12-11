import "dotenv/config";
import { createAdmin } from "../src/server/services/admin-bootstrap";
import { prisma } from "../src/server/db/client";

/**
 * CLI de criação do administrador master.
 *
 *   npm run admin:create
 *   ADMIN_EMAIL=admin@exemplo.com ADMIN_NAME="Fulano" npm run admin:create
 *
 * A senha NUNCA fica no repositório. Quando não informada, é gerada e
 * impressa uma única vez.
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const getArg = (name: string): string | undefined => {
    const index = args.indexOf(`--${name}`);
    return index >= 0 ? args[index + 1] : undefined;
  };

  const result = await createAdmin({
    email: getArg("email") ?? process.env.ADMIN_EMAIL,
    name: getArg("name") ?? process.env.ADMIN_NAME,
    password: getArg("password") ?? process.env.ADMIN_PASSWORD,
  });

  console.info("");
  console.info("═".repeat(64));
  console.info("  ADMINISTRADOR MASTER CRIADO");
  console.info("═".repeat(64));
  console.info(`  E-mail: ${result.email}`);

  if (result.generatedPassword) {
    console.info(`  Senha : ${result.generatedPassword}`);
    console.info("");
    console.info("  Esta senha é exibida apenas uma vez. Guarde-a agora.");
  } else {
    console.info("  Senha : (a informada na variável de ambiente)");
  }

  console.info("");
  console.info("  No primeiro login será exigida a troca de senha.");
  console.info("═".repeat(64));
  console.info("");
}

main()
  .then(async () => {
    await prisma.$disconnect();
    process.exit(0);
  })
  .catch(async (error: unknown) => {
    console.error("");
    console.error("Falha ao criar administrador:");
    console.error(error instanceof Error ? error.message : error);
    await prisma.$disconnect();
    process.exit(1);
  });
