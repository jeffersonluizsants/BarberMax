"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/field";
import { Alert } from "@/components/ui/card";

export function ForgotPasswordForm() {
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [debugLink, setDebugLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setError(null);
    setDebugLink(null);

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim();

    if (!email) {
      setError("Informe seu e-mail.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/v1/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const body = (await response.json()) as {
        message?: string;
        debugLink?: string;
        error?: { message: string };
      };

      if (!response.ok) {
        setError(body.error?.message ?? "Não foi possível processar o pedido.");
        return;
      }

      setMessage(body.message ?? "Se o e-mail existir, enviaremos as instruções.");
      if (body.debugLink) setDebugLink(body.debugLink);
    } catch {
      setError("Não foi possível conectar. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {error ? <Alert variant="error">{error}</Alert> : null}
      {message ? <Alert variant="success">{message}</Alert> : null}

      {debugLink ? (
        <Alert variant="info">
          <span className="block text-xs uppercase tracking-wide opacity-70">
            Ambiente de desenvolvimento
          </span>
          <Link href={debugLink} className="mt-1 block break-all text-brass-400 underline">
            Abrir link de redefinição
          </Link>
        </Alert>
      ) : null}

      <FormField
        label="E-mail da conta"
        htmlFor="email"
        hint="Enviaremos um link válido por 30 minutos."
      >
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="voce@exemplo.com"
          required
        />
      </FormField>

      <Button type="submit" size="lg" className="w-full" disabled={submitting}>
        {submitting ? (
          <>
            <Loader2 className="animate-spin" aria-hidden />
            Enviando…
          </>
        ) : (
          "Enviar instruções"
        )}
      </Button>

      <p className="pt-1 text-center text-sm text-ink-300">
        <Link href="/login" className="text-brass-400 underline-offset-4 hover:underline">
          Voltar para o login
        </Link>
      </p>
    </form>
  );
}
