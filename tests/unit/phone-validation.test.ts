import { describe, it, expect } from "vitest";
import { registerSchema, phoneSchema } from "@/lib/validations/auth";
import { formatBrazilianPhone } from "@/lib/phone";

describe("telefone brasileiro — normalização", () => {
  it.each([
    ["(71) 99999-0000", "5571999990000"],
    ["71 99999-0000", "5571999990000"],
    ["71999990000", "5571999990000"],
    ["+55 (71) 99999-0000", "5571999990000"],
    ["55 71 99999-0000", "5571999990000"],
    ["0055 71 99999-0000", "5571999990000"],
    ["071 99999-0000", "5571999990000"],
    ["(71) 3333-4444", "557133334444"],
    ["+55 (71) 3333-4444", "557133334444"],
  ])("normaliza %s para %s", (input, expected) => {
    expect(phoneSchema.parse(input)).toBe(expected);
  });

  it("preserva números com DDD 55", () => {
    expect(phoneSchema.parse("(55) 99999-0000")).toBe("5555999990000");
    expect(phoneSchema.parse("+55 (55) 99999-0000")).toBe("5555999990000");
    expect(phoneSchema.parse("(55) 3333-4444")).toBe("555533334444");
  });

  it("é idempotente (validação no cliente e no servidor)", () => {
    const first = phoneSchema.parse("(71) 99999-0000");
    expect(phoneSchema.parse(first)).toBe(first);

    // Reproduz o fluxo do formulário: o cliente valida e envia `parsed.data`;
    // o servidor valida o mesmo valor (já normalizado) novamente.
    const base = {
      name: "João da Silva",
      email: "joao@exemplo.com",
      password: "Senha1234",
      acceptTerms: true,
    };

    const client = registerSchema.safeParse({
      ...base,
      phone: "(71) 99999-0000",
    });
    expect(client.success).toBe(true);
    if (!client.success) return;

    const server = registerSchema.safeParse(client.data);
    expect(server.success).toBe(true);
    if (server.success) {
      expect(server.data.phone).toBe("5571999990000");
    }
  });

  it.each([
    ["", "Informe o telefone."],
    ["123", "Telefone inválido"],
    ["99999-0000", "Telefone inválido"],
    ["(71) 99999-00000", "Telefone inválido"],
  ])("rejeita %s", (input, message) => {
    const result = phoneSchema.safeParse(input);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain(message);
    }
  });
});

describe("telefone brasileiro — formatação", () => {
  it("formata celular e fixo a partir do valor armazenado", () => {
    expect(formatBrazilianPhone("5571999990000")).toBe("(71) 99999-0000");
    expect(formatBrazilianPhone("557133334444")).toBe("(71) 3333-4444");
  });

  it("não confunde DDD 55 com DDI", () => {
    expect(formatBrazilianPhone("5555999990000")).toBe("(55) 99999-0000");
    expect(formatBrazilianPhone("555533334444")).toBe("(55) 3333-4444");
  });

  it("devolve o valor original quando não reconhece", () => {
    expect(formatBrazilianPhone("123")).toBe("123");
  });
});
