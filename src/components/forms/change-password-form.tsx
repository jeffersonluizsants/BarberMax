"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { changePasswordSchema } from "@/lib/validations/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/field";
import { Alert } from "@/components/ui/card";

export function ChangePasswordForm({ forced }: { forced: boolean }) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setFieldErrors({});

    const formData = new FormData(event.currentTarget);
    const payload = {
      currentPassword: String(formData.get("currentPassword") ?? ""),
      newPassword: String(formData.get("newPassword") ?? ""),
      confirmPassword: String(formData.get("confirmPassword") ?? ""),
    };

    const parsed = changePasswordSchema.safeParse(payload);
    if (!parsed.success) {
      const errors: Record<string, string[]> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.map(String).join(".") || "_root";
        (errors[key] ??= []).push(issue.message);
      }
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/v1/me/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const body = (await response.json()) as {
        message?: string;
        error?: { message: string; fieldErrors?: Record<string, string[]> };
      };

      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível alterar a senha.");
        if (body.error?.fieldErrors) setFieldErrors(body.error.fieldErrors);
        return;
      }

      setSuccess(body.message ?? "Senha alterada.");
      // Todas as sessões foram revogadas: é necessário entrar de novo.
      setTimeout(() => {
        router.replace("/login");
        router.refresh();
      }, 1500);
    } catch {
      setError("Não foi possível conectar. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {forced ? (
        <Alert variant="info">
          Por segurança, é necessário definir uma nova senha antes de continuar.
        </Alert>
      ) : null}

      {error ? <Alert variant="error">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}

      <FormField
        label="Senha atual"
        htmlFor="currentPassword"
        error={fieldErrors.currentPassword?.[0]}
      >
        <Input
          id="currentPassword"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          aria-invalid={Boolean(fieldErrors.currentPassword)}
          required
        />
      </FormField>

      <FormField
        label="Nova senha"
        htmlFor="newPassword"
        error={fieldErrors.newPassword?.[0]}
        hint="Mínimo de 8 caracteres, com letras e números."
      >
        <Input
          id="newPassword"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(fieldErrors.newPassword)}
          required
        />
      </FormField>

      <FormField
        label="Confirmar nova senha"
        htmlFor="confirmPassword"
        error={fieldErrors.confirmPassword?.[0]}
      >
        <Input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(fieldErrors.confirmPassword)}
          required
        />
      </FormField>

      <Button type="submit" size="lg" className="w-full" disabled={submitting}>
        {submitting ? (
          <>
            <Loader2 className="animate-spin" aria-hidden />
            Alterando…
          </>
        ) : (
          "Alterar senha"
        )}
      </Button>
    </form>
  );
}
