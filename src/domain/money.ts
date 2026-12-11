/**
 * Dinheiro sempre em CENTAVOS (inteiros).
 *
 * Nunca usar ponto flutuante para dinheiro: 0.1 + 0.2 !== 0.3.
 * A conversão para decimal acontece apenas na borda (exibição/entrada).
 */

const BRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

/** 1250 → "R$ 12,50" */
export function formatCents(cents: number, currency = "BRL"): string {
  const formatter =
    currency === "BRL"
      ? BRL
      : new Intl.NumberFormat("pt-BR", { style: "currency", currency });
  return formatter.format(cents / 100);
}

/**
 * "12,50" | "12.50" | "R$ 12,50" → 1250
 * Retorna `null` se não for um valor monetário válido.
 */
export function parseMoneyToCents(input: string): number | null {
  if (typeof input !== "string") return null;

  const cleaned = input
    .trim()
    .replace(/^R\$\s*/i, "")
    .replace(/\s/g, "");

  if (cleaned === "") return null;

  // Aceita "1.234,56" (pt-BR) e "1234.56" (en)
  const hasComma = cleaned.includes(",");
  const normalized = hasComma
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;

  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) return null;

  // Arredonda para evitar 1249.9999999 por imprecisão de float na entrada.
  return Math.round(value * 100);
}

/** 1250 → "12,50" (para inputs, sem símbolo) */
export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

/** Soma segura de centavos, com checagem de inteiros. */
export function sumCents(...values: number[]): number {
  return values.reduce((total, value) => {
    if (!Number.isInteger(value)) {
      throw new Error(`Valor monetário inválido (não inteiro): ${value}`);
    }
    return total + value;
  }, 0);
}

export function isValidCents(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}
