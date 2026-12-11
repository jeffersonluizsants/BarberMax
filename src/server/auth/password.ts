import { hash, verify } from "@node-rs/argon2";

/**
 * Sem `server-only`: usado também por scripts CLI (seed, criação de admin).
 * A proteção contra import no cliente vem dos módulos que o consomem.
 */

/**
 * Hash de senha com Argon2id.
 *
 * Parâmetros seguem a recomendação OWASP (2024) para Argon2id:
 *   memoryCost 19 MiB, timeCost 2, parallelism 1.
 *
 * O hash resultante (~100 bytes) já embute salt e parâmetros, então não é
 * necessário armazenar salt separado nem versionar o formato manualmente.
 */
/**
 * `Algorithm.Argon2id = 2` na API nativa. O pacote declara o enum como
 * `const enum`, que não pode ser lido com `isolatedModules` habilitado
 * (exigido pelo Next). Usamos o valor numérico com o comentário de origem.
 */
const ARGON2ID = 2;

const ARGON2_OPTIONS = {
  algorithm: ARGON2ID,
  memoryCost: 19_456, // KiB (~19 MiB)
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
} as const;

export async function hashPassword(plainPassword: string): Promise<string> {
  if (!plainPassword || plainPassword.length < 8) {
    throw new Error("Senha deve ter pelo menos 8 caracteres.");
  }
  return hash(plainPassword, ARGON2_OPTIONS);
}

/**
 * Verifica a senha em tempo aproximadamente constante quanto ao formato.
 *
 * Retorna `false` em qualquer falha — nunca lança para o chamador, para não
 * vazar diferença de comportamento entre "usuário não existe" e "senha errada".
 */
export async function verifyPassword(
  plainPassword: string,
  storedHash: string,
): Promise<boolean> {
  if (!plainPassword || !storedHash) return false;

  try {
    return await verify(storedHash, plainPassword);
  } catch {
    return false;
  }
}

/**
 * Hash descartável usado para igualar o tempo de resposta quando o e-mail
 * não existe. Sem isso, um atacante distingue contas válidas pelo tempo.
 */
let dummyHashPromise: Promise<string> | null = null;

export function getDummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword("dummy-password-for-timing-equalization-1234");
  return dummyHashPromise;
}
