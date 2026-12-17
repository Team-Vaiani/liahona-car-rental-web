"use client";

import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { requestPasswordReset } from "@/api/password";
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, FormField, Input } from "@/components/ui";
import { content } from "@/content";

const t = content.admin.forgotPassword;

const schema = z.object({ email: z.string().trim().pipe(z.email(content.validation.email)) });

/** "Forgot your password?" for staff: emails a link to choose a new one. */
export function ForgotPasswordForm() {
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { email: "" } });
  const mutation = useMutation({ mutationFn: (values: z.infer<typeof schema>) => requestPasswordReset(values.email) });

  return (
    <div className="flex w-full max-w-form flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle as="h1" className="text-2xl">
            {t.title}
          </CardTitle>
          <p className="text-muted">{t.description}</p>
        </CardHeader>
        <CardContent>
          {mutation.isSuccess ? (
            <Alert variant="success">{t.sent(mutation.variables.email.trim())}</Alert>
          ) : (
            <form onSubmit={form.handleSubmit((values) => mutation.mutate(values))} noValidate className="flex flex-col gap-4">
              {mutation.isError && <Alert variant="danger">{t.error}</Alert>}
              <FormField label={t.email} required error={form.formState.errors.email?.message}>
                <Input {...form.register("email")} type="email" autoComplete="username" />
              </FormField>
              <Button type="submit" size="lg" loading={mutation.isPending}>
                {mutation.isPending ? t.submitting : t.submit}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Button asChild variant="link" className="self-center">
        <Link href="/admin/login">{t.backToLogin}</Link>
      </Button>
    </div>
  );
}
