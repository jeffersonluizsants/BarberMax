"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { registerSchema } from "@/lib/validations/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/field";
import { Alert } from "@/components/ui/card";

type ApiErrorBody = {
  error: { code: string; message: string; fieldErrors?: Record<string, string[]> };
};

export function RegisterForm() {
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
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      password: String(formData.get("password") ?? ""),
      acceptTerms: formData.get("acceptTerms") === "on",
    };

    const parsed = registerSchema.safeParse(payload);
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
      const response = await fetch("/api/v1/auth/register", {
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

      <FormField label="Nome completo" htmlFor="name" error={fieldErrors.name?.[0]}>
        <Input
          id="name"
          name="name"
          autoComplete="name"
          placeholder="Seu nome"
          aria-invalid={Boolean(fieldErrors.name)}
          required
        />
      </FormField>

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

      <FormField
        label="Telefone (WhatsApp)"
        htmlFor="phone"
        error={fieldErrors.phone?.[0]}
        hint="Com DDD. Usado para contato sobre o agendamento."
      >
        <Input
          id="phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="(71) 99999-0000"
          aria-invalid={Boolean(fieldErrors.phone)}
          required
        />
      </FormField>

      <FormField
        label="Senha"
        htmlFor="password"
        error={fieldErrors.password?.[0]}
        hint="Mínimo de 8 caracteres, com letras e números."
      >
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder="••••••••"
          aria-invalid={Boolean(fieldErrors.password)}
          required
        />
      </FormField>

      <div className="space-y-1.5">
        <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink-200">
          <input
            type="checkbox"
            name="acceptTerms"
            className="mt-0.5 size-4 shrink-0 rounded border-ink-600 bg-ink-900 accent-brass-500"
          />
          <span>
            Li e aceito os{" "}
            <Link href="/termos" className="text-brass-400 underline-offset-4 hover:underline">
              termos de uso
            </Link>{" "}
            e a{" "}
            <Link href="/privacidade" className="text-brass-400 underline-offset-4 hover:underline">
              política de privacidade
            </Link>
            .
          </span>
        </label>
        {fieldErrors.acceptTerms?.[0] ? (
          <p role="alert" className="text-xs text-[var(--color-status-canceled)]">
            {fieldErrors.acceptTerms[0]}
          </p>
        ) : null}
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={submitting}>
        {submitting ? (
          <>
            <Loader2 className="animate-spin" aria-hidden />
            Criando conta…
          </>
        ) : (
          "Criar conta"
        )}
      </Button>

      <p className="pt-1 text-center text-sm text-ink-300">
        Já tem conta?{" "}
        <Link href="/login" className="text-brass-400 underline-offset-4 hover:underline">
          Entrar
        </Link>
      </p>
    </form>
  );
}
