import { describe, it, expect } from "vitest";
import {
  permissionsForRoles,
  hasPermission,
  defaultHomeFor,
  ALL_PERMISSIONS,
  ROLE_PERMISSIONS,
  type Permission,
} from "@/domain/permissions";

describe("permissions (RBAC)", () => {
  describe("matriz de papéis", () => {
    it("cliente NÃO tem acesso administrativo nem financeiro", () => {
      const permissions = permissionsForRoles(["CLIENT"]);

      expect(hasPermission(permissions, "appointments:create:self")).toBe(true);
      expect(hasPermission(permissions, "appointments:read:self")).toBe(true);

      // Fronteiras críticas
      expect(hasPermission(permissions, "users:read")).toBe(false);
      expect(hasPermission(permissions, "roles:manage")).toBe(false);
      expect(hasPermission(permissions, "finance:read")).toBe(false);
      expect(hasPermission(permissions, "finance:write")).toBe(false);
      expect(hasPermission(permissions, "audit:read")).toBe(false);
      expect(hasPermission(permissions, "platform:admin")).toBe(false);
      expect(hasPermission(permissions, "appointments:read:any")).toBe(false);
    });

    it("profissional administra a operação, mas não os usuários/plataforma", () => {
      const permissions = permissionsForRoles(["PROFESSIONAL"]);

      expect(hasPermission(permissions, "appointments:read:any")).toBe(true);
      expect(hasPermission(permissions, "appointments:transition")).toBe(true);
      expect(hasPermission(permissions, "services:write")).toBe(true);
      expect(hasPermission(permissions, "stock:write")).toBe(true);
      expect(hasPermission(permissions, "finance:write")).toBe(true);
      expect(hasPermission(permissions, "settings:write")).toBe(true);

      // Regra 3: não pode alterar permissões nem administrar a plataforma
      expect(hasPermission(permissions, "users:read")).toBe(false);
      expect(hasPermission(permissions, "users:write")).toBe(false);
      expect(hasPermission(permissions, "roles:manage")).toBe(false);
      expect(hasPermission(permissions, "platform:admin")).toBe(false);
    });

    it("admin tem todas as permissões", () => {
      const permissions = permissionsForRoles(["ADMIN"]);
      for (const permission of ALL_PERMISSIONS) {
        expect(hasPermission(permissions, permission)).toBe(true);
      }
    });

    it("não existe permissão de leitura de senha em nenhum papel", () => {
      const allGranted = new Set<Permission>();
      for (const role of Object.keys(ROLE_PERMISSIONS)) {
        for (const permission of permissionsForRoles([role as "CLIENT"])) {
          allGranted.add(permission);
        }
      }
      for (const permission of allGranted) {
        expect(permission).not.toMatch(/password/i);
      }
    });
  });

  describe("hasPermission", () => {
    it("exige TODAS as permissões quando recebe uma lista", () => {
      const permissions = permissionsForRoles(["CLIENT"]);
      expect(hasPermission(permissions, ["profile:read", "profile:write"])).toBe(true);
      expect(hasPermission(permissions, ["profile:read", "finance:read"])).toBe(false);
    });

    it("funciona com papel inexistente sem explodir", () => {
      const permissions = permissionsForRoles(["DESCONHECIDO" as "CLIENT"]);
      expect(permissions.size).toBe(0);
    });
  });

  describe("união de papéis", () => {
    it("um usuário com dois papéis recebe a união", () => {
      const permissions = permissionsForRoles(["CLIENT", "PROFESSIONAL"]);
      expect(hasPermission(permissions, "appointments:read:self")).toBe(true);
      expect(hasPermission(permissions, "appointments:read:any")).toBe(true);
      expect(hasPermission(permissions, "users:read")).toBe(false);
    });
  });

  describe("defaultHomeFor", () => {
    it("direciona cada perfil para seu painel", () => {
      expect(defaultHomeFor(["CLIENT"])).toBe("/minha-conta");
      expect(defaultHomeFor(["PROFESSIONAL"])).toBe("/painel");
      expect(defaultHomeFor(["ADMIN"])).toBe("/admin");
    });

    it("admin prevalece sobre profissional", () => {
      expect(defaultHomeFor(["PROFESSIONAL", "ADMIN"])).toBe("/admin");
    });
  });
});
