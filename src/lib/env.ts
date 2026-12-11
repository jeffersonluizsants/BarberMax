import { z } from "zod";

/**
 * Validação das variáveis de ambiente.
 * Falha no boot se algo obrigatório estiver ausente — melhor quebrar no
 * deploy do que descobrir em runtime com um erro obscuro.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL é obrigatória"),
  DIRECT_URL: z.string().min(1).optional(),
  AUTH_SECRET: z
    .string()
    .min(32, "AUTH_SECRET deve ter pelo menos 32 caracteres"),
  APP_TIMEZONE: z.string().default("America/Bahia"),
  APP_CURRENCY: z.string().default("BRL"),
  APP_URL: z.string().url().default("http://localhost:3000"),

  MAIL_PROVIDER: z.enum(["resend", "smtp", "log"]).optional(),
  RESEND_API_KEY: z.string().optional(),
  MAIL_FROM: z.string().optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

function loadEnv(): AppEnv {
  // Next.js carrega .env automaticamente; aqui apenas validamos.
  const parsed = envSchema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: process.env.DATABASE_URL,
    DIRECT_URL: process.env.DIRECT_URL,
    AUTH_SECRET: process.env.AUTH_SECRET,
    APP_TIMEZONE: process.env.APP_TIMEZONE,
    APP_CURRENCY: process.env.APP_CURRENCY,
    APP_URL: process.env.APP_URL,
    MAIL_PROVIDER: process.env.MAIL_PROVIDER,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    MAIL_FROM: process.env.MAIL_FROM,
  });

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  · ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(
      `Variáveis de ambiente inválidas:\n${issues}\n\nVerifique seu arquivo .env (veja .env.example).`,
    );
  }

  // Em produção, exigir provedor de e-mail real no momento do ENVIO.
  // A checagem fica fora do carregamento do módulo para não quebrar o build.
  return parsed.data;
}

/**
 * Verifica a configuração de e-mail antes de enviar.
 * Chamada pelo serviço de e-mail, não no carregamento do ambiente.
 */
export function assertMailConfigured(): void {
  const data = getEnv();
  if (data.NODE_ENV !== "production") return;

  const provider = data.MAIL_PROVIDER;
  if (!provider || provider === "log") {
    throw new Error(
      "Em produção, MAIL_PROVIDER deve ser 'resend' ou 'smtp' (envio de e-mail é obrigatório).",
    );
  }
  if (provider === "resend" && !data.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY é obrigatória quando MAIL_PROVIDER=resend.");
  }
}

/**
 * Acesso lazy: valida na primeira leitura, para que o build do Next não
 * exija todas as variáveis no momento da análise estática.
 */
let cached: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cached) cached = loadEnv();
  return cached;
}

export const env = new Proxy({} as AppEnv, {
  get(_target, prop: string) {
    return getEnv()[prop as keyof AppEnv];
  },
});
