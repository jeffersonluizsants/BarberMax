"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { loginSchema } from "@/lib/validations/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/field";
import { Alert } from "@/components/ui/card";

type ApiErrorBody = {
  error: { code: string; message: string; fieldErrors?: Record<string, string[]> };
};

export function LoginForm() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const formData = new FormData(event.currentTarget);
    const payload = {
      email: String(formData.get("email") ?? ""),
      password: String(formData.get("password") ?? ""),
      rememberMe: formData.get("rememberMe") === "on",
    };

    // Validação no cliente espelha a do servidor (mesmo schema Zod).
    const parsed = loginSchema.safeParse(payload);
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
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      if (!response.ok) {
        const body = (await response.json()) as ApiErrorBody;
        setFormError(body.error.message);
        if (body.error.fieldErrors) setFieldErrors(body.error.fieldErrors);
        return;
      }

      const body = (await response.json()) as { redirectTo: string };
      router.replace(body.redirectTo);
      router.refresh();
    } catch {
      setFormError("Não foi possível conectar. Verifique sua internet.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {formError ? <Alert variant="error">{formError}</Alert> : null}

      <FormField label="E-mail" htmlFor="email" error={fieldErrors.email?.[0]}>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="voce@exemplo.com"
          aria-invalid={Boolean(fieldErrors.email)}
          required
        />
      </FormField>

      <FormField label="Senha" htmlFor="password" error={fieldErrors.password?.[0]}>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="••••••••"
          aria-invalid={Boolean(fieldErrors.password)}
          required
        />
      </FormField>

      <div className="flex items-center justify-between gap-3 pt-1">
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-200">
          <input
            type="checkbox"
            name="rememberMe"
            className="size-4 rounded border-ink-600 bg-ink-900 accent-brass-500"
          />
          Lembrar de mim
        </label>

        <Link
          href="/esqueci-senha"
          className="text-sm text-brass-400 underline-offset-4 hover:underline"
        >
          Esqueci a senha
        </Link>
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={submitting}>
        {submitting ? (
          <>
            <Loader2 className="animate-spin" aria-hidden />
            Entrando…
          </>
        ) : (
          "Entrar"
        )}
      </Button>

      <p className="pt-1 text-center text-sm text-ink-300">
        Ainda não tem conta?{" "}
        <Link href="/cadastro" className="text-brass-400 underline-offset-4 hover:underline">
          Criar conta
        </Link>
      </p>
    </form>
  );
}
