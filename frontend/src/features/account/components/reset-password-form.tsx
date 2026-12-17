"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ApiError } from "@/api/client";
import { setOwnPassword } from "@/api/password";
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, FormField, Input, useToast } from "@/components/ui";
import { content } from "@/content";
import { accountKey, useAccount } from "../hooks/use-account";

const t = content.account.resetPassword;

const schema = z
  .object({ password: z.string().min(8, content.validation.passwordShort), confirm: z.string() })
  .refine((values) => values.password === values.confirm, { message: t.mismatch, path: ["confirm"] });
type Values = z.infer<typeof schema>;

/**
 * Where the "Choose a new password" email lands. The link has already signed the customer in (through
 * /auth/callback), so they only type the new password. Without a session the link was expired or used.
 */
export function ResetPasswordForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const account = useAccount();
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { password: "", confirm: "" } });
  const mutation = useMutation({
    mutationFn: (values: Values) => setOwnPassword(values.password),
    onSuccess: async () => {
      toast({ title: t.saved, variant: "success" });
      await queryClient.invalidateQueries({ queryKey: accountKey });
      router.replace("/my-bookings");
    },
  });
  const errorCode = mutation.error instanceof ApiError ? mutation.error.code : "unknown";
  const errorMessage = errorCode in t.errors ? t.errors[errorCode as keyof typeof t.errors] : t.errors.unknown;
  const { errors } = form.formState;

  return (
    <Card variant="raised" className="w-full max-w-form">
      <CardHeader>
        <CardTitle as="h1" className="text-3xl font-extrabold tracking-display">
          {t.title}
        </CardTitle>
        <p className="text-muted">{t.subtitle}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {account.isSuccess && !account.data ? (
          <>
            <Alert variant="danger" highlight>
              {t.noSession}
            </Alert>
            <Button asChild size="lg" variant="accent">
              <Link href="/forgot-password">{t.newLink}</Link>
            </Button>
          </>
        ) : (
          <form onSubmit={form.handleSubmit((values) => mutation.mutate(values))} noValidate className="flex flex-col gap-4">
            {mutation.isError && (
              <Alert variant="danger" highlight>
                {errorMessage}
              </Alert>
            )}
            <FormField label={t.password} hint={t.hint} required error={errors.password?.message}>
              <Input {...form.register("password")} type="password" autoComplete="new-password" />
            </FormField>
            <FormField label={t.confirm} required error={errors.confirm?.message}>
              <Input {...form.register("confirm")} type="password" autoComplete="new-password" />
            </FormField>
            <Button
              type="submit"
              size="lg"
              variant="accent"
              disabled={!account.data}
              loading={mutation.isPending || mutation.isSuccess}
            >
              {mutation.isPending || mutation.isSuccess ? t.submitting : t.submit}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
