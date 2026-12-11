import { describe, it, expect } from "vitest";
import {
  formatCents,
  parseMoneyToCents,
  centsToInput,
  sumCents,
  isValidCents,
} from "@/domain/money";

describe("money", () => {
  describe("parseMoneyToCents", () => {
    it("aceita formato brasileiro com vírgula", () => {
      expect(parseMoneyToCents("12,50")).toBe(1250);
      expect(parseMoneyToCents("1.234,56")).toBe(123456);
      expect(parseMoneyToCents("0,99")).toBe(99);
    });

    it("aceita formato com ponto decimal", () => {
      expect(parseMoneyToCents("12.50")).toBe(1250);
      expect(parseMoneyToCents("45")).toBe(4500);
    });

    it("ignora o símbolo da moeda e espaços", () => {
      expect(parseMoneyToCents("R$ 45,00")).toBe(4500);
      expect(parseMoneyToCents("  R$  7,90  ")).toBe(790);
    });

    it("rejeita entradas inválidas", () => {
      expect(parseMoneyToCents("")).toBeNull();
      expect(parseMoneyToCents("abc")).toBeNull();
      expect(parseMoneyToCents("-10,00")).toBeNull();
      expect(parseMoneyToCents("10,999")).toBeNull();
      expect(parseMoneyToCents("1.2.3")).toBeNull();
    });

    it("não sofre com imprecisão de ponto flutuante", () => {
      expect(parseMoneyToCents("0,07")).toBe(7);
      expect(parseMoneyToCents("19,99")).toBe(1999);
      expect(parseMoneyToCents("1234,56")).toBe(123456);
    });
  });

  describe("formatCents", () => {
    it("formata em real brasileiro", () => {
      // Espaço não separável varia por ambiente; comparamos o conteúdo.
      expect(formatCents(1250).replace(/\s/g, " ")).toBe("R$ 12,50");
      expect(formatCents(0).replace(/\s/g, " ")).toBe("R$ 0,00");
      expect(formatCents(123456).replace(/\s/g, " ")).toBe("R$ 1.234,56");
    });
  });

  describe("centsToInput", () => {
    it("converte centavos para input com vírgula", () => {
      expect(centsToInput(1250)).toBe("12,50");
      expect(centsToInput(500)).toBe("5,00");
    });
  });

  describe("sumCents", () => {
    it("soma valores exatos", () => {
      expect(sumCents(10, 20, 30)).toBe(60);
    });

    it("recusa valores não inteiros", () => {
      expect(() => sumCents(10.5, 20)).toThrow(/não inteiro/);
    });
  });

  describe("isValidCents", () => {
    it("aceita inteiros não negativos", () => {
      expect(isValidCents(0)).toBe(true);
      expect(isValidCents(1999)).toBe(true);
    });

    it("rejeita negativos, decimais e não números", () => {
      expect(isValidCents(-1)).toBe(false);
      expect(isValidCents(10.5)).toBe(false);
      expect(isValidCents("10")).toBe(false);
      expect(isValidCents(null)).toBe(false);
    });
  });
});
