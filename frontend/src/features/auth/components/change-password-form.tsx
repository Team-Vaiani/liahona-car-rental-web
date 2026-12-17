"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ApiError } from "@/api/client";
import { changePasswordWithCode, requestPasswordCode } from "@/api/password";
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, FormField, Input } from "@/components/ui";
import { content } from "@/content";
import { useAuth } from "../hooks/use-auth";

const t = content.admin.account;
const p = content.admin.setPassword;

const schema = z
  .object({
    code: z.string().trim().regex(/^\d{6}$/, content.validation.code),
    password: z.string().min(8, p.tooShort),
    confirm: z.string(),
  })
  .refine((values) => values.password === values.confirm, { message: p.mismatch, path: ["confirm"] });

type Values = z.infer<typeof schema>;

function errorMessage(error: unknown): string {
  const code = error instanceof ApiError ? error.code : "unknown";
  return code in t.errors ? t.errors[code as keyof typeof t.errors] : t.errors.unknown;
}

/**
 * Admin → Your account: change your own password. Step 1 emails a 6-digit code to the account's
 * address; step 2 takes the code with the new password, so the change needs the inbox as well as the
 * signed-in session.
 */
export function ChangePasswordForm() {
  const { session } = useAuth();
  const email = session?.email ?? "";
  const [codeSent, setCodeSent] = useState(false);
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { code: "", password: "", confirm: "" } });
  const { errors } = form.formState;

  const sendCode = useMutation({ mutationFn: requestPasswordCode, onSuccess: () => setCodeSent(true) });
  const change = useMutation({
    mutationFn: (values: Values) => changePasswordWithCode(values.code, values.password),
    onSuccess: () => {
      form.reset();
      setCodeSent(false);
      sendCode.reset();
    },
  });

  return (
    <Card className="max-w-form">
      <CardHeader>
        <CardTitle as="h2">{t.passwordTitle}</CardTitle>
        <p className="text-muted">{t.passwordIntro(email)}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {change.isSuccess && (
          <Alert variant="success">
            {t.changed}
          </Alert>
        )}
        {sendCode.isError && <Alert variant="danger">{errorMessage(sendCode.error)}</Alert>}

        {!codeSent ? (
          <Button
            className="self-start"
            loading={sendCode.isPending}
            onClick={() => {
              change.reset();
              sendCode.mutate();
            }}
          >
            {sendCode.isPending ? t.sendingCode : t.sendCode}
          </Button>
        ) : (
          <form onSubmit={form.handleSubmit((values) => change.mutate(values))} noValidate className="flex flex-col gap-4">
            <Alert variant="info">
              {t.codeSent(email)}
            </Alert>
            {change.isError && <Alert variant="danger">{errorMessage(change.error)}</Alert>}
            <FormField label={t.code} required error={errors.code?.message}>
              <Input {...form.register("code")} inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
            </FormField>
            <FormField label={p.password} hint={p.hint} required error={errors.password?.message}>
              <Input {...form.register("password")} type="password" autoComplete="new-password" />
            </FormField>
            <FormField label={p.confirm} required error={errors.confirm?.message}>
              <Input {...form.register("confirm")} type="password" autoComplete="new-password" />
            </FormField>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" loading={change.isPending}>
                {change.isPending ? t.submitting : t.submit}
              </Button>
              <Button type="button" variant="link" disabled={sendCode.isPending} onClick={() => sendCode.mutate()}>
                {t.resendCode}
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
