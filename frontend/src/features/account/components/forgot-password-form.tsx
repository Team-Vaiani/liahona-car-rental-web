"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { requestCustomerPasswordReset } from "@/api/password";
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, FormField, Input } from "@/components/ui";
import { content } from "@/content";
import { codeEmailSchema, type CodeEmailValues } from "../schemas";

const t = content.account.forgotPassword;

/** "Forgot Your Password?" for customers: emails a link to choose a new one. */
export function CustomerForgotPasswordForm() {
  // Coming from the sign-up page's "already registered" message, the email is filled in already.
  const email = useSearchParams().get("email") ?? "";
  const form = useForm<CodeEmailValues>({ resolver: zodResolver(codeEmailSchema), defaultValues: { email } });
  const mutation = useMutation({ mutationFn: (values: CodeEmailValues) => requestCustomerPasswordReset(values.email) });

  return (
    <div className="flex w-full max-w-form flex-col gap-6">
      <Card variant="raised">
        <CardHeader>
          <CardTitle as="h1" className="text-3xl font-extrabold tracking-display">
            {t.title}
          </CardTitle>
          <p className="text-muted">{t.subtitle}</p>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {mutation.isSuccess ? (
            <Alert variant="success" title={t.sentTitle} highlight>
              {t.sent(mutation.variables.email.trim())}
            </Alert>
          ) : (
            <form onSubmit={form.handleSubmit((values) => mutation.mutate(values))} noValidate className="flex flex-col gap-4">
              {mutation.isError && (
                <Alert variant="danger" highlight>
                  {t.error}
                </Alert>
              )}
              <FormField label={t.email} required error={form.formState.errors.email?.message}>
                <Input {...form.register("email")} type="email" autoComplete="email" />
              </FormField>
              <Button type="submit" size="lg" variant="accent" loading={mutation.isPending}>
                {mutation.isPending ? t.submitting : t.submit}
              </Button>
            </form>
          )}
          <p className="text-sm">
            <Link href="/login" className="underline underline-offset-4">
              {t.backToLogin}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
