/**
 * Telefone brasileiro — normalização e formatação.
 *
 * Regras:
 * - Aceita qualquer máscara (parênteses, espaços, traços).
 * - Aceita DDI 55 opcional (`+55`, `55`) e prefixo de discagem `0`.
 * - É idempotente: normalizar um número já normalizado (`55` + DDD + número)
 *   devolve exatamente o mesmo valor. Isso é importante porque o formulário
 *   valida no cliente e o servidor valida de novo o valor já transformado.
 */

/** Remove zeros à esquerda e DDI 55, devolvendo DDD + número. */
export function brazilianLocalDigits(value: string): string {
  let digits = value.replace(/\D/g, "").replace(/^0+/, "");

  // Número já com DDI 55 (12 = fixo, 13 = celular). Um número local com DDD 55
  // tem 10 ou 11 dígitos, então não é confundido com o DDI.
  if (digits.length >= 12 && digits.length <= 13 && digits.startsWith("55")) {
    digits = digits.slice(2);
  }

  return digits;
}

/**
 * Normaliza para o formato canônico `55` + DDD + número (apenas dígitos).
 * Retorna `null` quando não há 10 ou 11 dígitos locais.
 */
export function normalizeBrazilianPhone(value: string): string | null {
  const local = brazilianLocalDigits(value);
  if (local.length !== 10 && local.length !== 11) return null;
  return `55${local}`;
}

/** Formata para exibição: `(71) 99999-0000` (celular) ou `(71) 3333-4444` (fixo). */
export function formatBrazilianPhone(value: string): string {
  const local = brazilianLocalDigits(value);

  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }

  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }

  return value;
}
