"use client";

import Link from "next/link";
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, FormField, Input } from "@/components/ui";
import { content } from "@/content";
import { PrivacyNote } from "@/features/shared/privacy-note";
import { useSignup } from "../hooks/use-signup";

const t = content.account.signup;

export function SignupForm() {
  const { form, onSubmit, isSubmitting, errorCode } = useSignup();
  const { register, formState } = form;
  const { errors } = formState;

  return (
    <Card variant="raised" className="w-full max-w-form">
      <CardHeader>
        <CardTitle as="h1" className="text-3xl font-extrabold tracking-display">
          {t.title}
        </CardTitle>
        <p className="text-muted">{t.subtitle}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {errorCode && (
            <Alert variant={errorCode === "confirm_email" ? "info" : "danger"} highlight>
              {t.errors[errorCode]}
              {errorCode === "duplicate_email" && (
                <Button
                  asChild
                  variant="outline"
                  className="mt-3 flex w-fit border-(--alert-error-foreground) bg-(--alert-error-foreground) text-(--alert-error-border) hover:border-(--alert-error-foreground) hover:bg-(--alert-error-foreground) hover:underline"
                >
                  <Link href={`/forgot-password?email=${encodeURIComponent(form.getValues("email").trim())}`}>{t.forgotPassword}</Link>
                </Button>
              )}
            </Alert>
          )}
          <FormField label={t.name} required error={errors.name?.message}>
            <Input {...register("name")} autoComplete="name" />
          </FormField>
          <FormField label={t.email} required error={errors.email?.message}>
            <Input {...register("email")} type="email" autoComplete="email" />
          </FormField>
          <FormField label={t.password} required hint={t.passwordHint} error={errors.password?.message}>
            <Input {...register("password")} type="password" autoComplete="new-password" />
          </FormField>
          <PrivacyNote />
          <Button type="submit" size="lg" variant="accent" loading={isSubmitting}>
            {isSubmitting ? t.submitting : t.submit}
          </Button>
        </form>
        <p className="text-sm">
          {t.haveAccount} <Link href="/login" className="underline underline-offset-4">{t.loginLink}</Link>
        </p>
      </CardContent>
    </Card>
  );
}
