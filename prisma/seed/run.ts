import "dotenv/config";
import { seedReference } from "./reference";

/**
 * Runner do seed.
 *
 * `npm run db:seed`           → apenas referência (seguro em produção)
 * `npm run db:seed -- --demo` → referência + demonstração (bloqueado em prod)
 */
async function main(): Promise<void> {
  const withDemo = process.argv.includes("--demo");

  await seedReference();

  if (withDemo) {
    const { seedDemo } = await import("./demo");
    await seedDemo();
  }

  console.info("[seed] Finalizado.");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("[seed] Falhou:", error);
    process.exit(1);
  });
