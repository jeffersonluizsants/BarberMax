import { createHash, randomBytes } from "node:crypto";

/**
 * Tokens opacos para sessão e reset de senha.
 *
 * O token real só existe em dois lugares: no cookie do navegador e na
 * memória do servidor durante a requisição. O banco guarda apenas o SHA-256.
 * Assim, um vazamento do banco não permite sequestrar sessões.
 */

/** 32 bytes de entropia → 43 caracteres base64url. */
export function generateOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Comparação em tempo constante para hashes hexadecimais de mesmo tamanho. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;

  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
