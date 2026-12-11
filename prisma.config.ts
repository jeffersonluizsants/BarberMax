import "dotenv/config";
import path from "node:path";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: path.join("prisma", "schema.prisma"),
  migrations: {
    path: path.join("prisma", "migrations"),
    seed: "tsx prisma/seed/run.ts",
  },
  datasource: {
    // Migrations usam conexão direta; o runtime usa a pooled (ver src/server/db).
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
});
