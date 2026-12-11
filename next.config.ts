import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Fixa a raiz do workspace: evita que o Turbopack suba até o home do usuário.
  turbopack: {
    root: path.resolve(__dirname),
  },
  serverExternalPackages: ["@node-rs/argon2", "@prisma/client"],
  experimental: {
    optimizePackageImports: ["lucide-react", "date-fns"],
  },
};

export default nextConfig;
