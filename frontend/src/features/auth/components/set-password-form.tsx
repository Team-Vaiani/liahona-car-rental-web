"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ApiError } from "@/api/client";
import { setOwnPassword } from "@/api/password";
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, FormField, Input, useToast } from "@/components/ui";
import { content } from "@/content";

const t = content.admin.setPassword;

const schema = z
  .object({ password: z.string().min(8, t.tooShort), confirm: z.string() })
  .refine((values) => values.password === values.confirm, { message: t.mismatch, path: ["confirm"] });

/**
 * For a staff member arriving from their invitation email, or from a "Forgot your password?" link
 * (?reason=reset). The link has already signed them in.
 */
export function SetPasswordForm() {
  const router = useRouter();
  const { toast } = useToast();
  const isReset = useSearchParams().get("reason") === "reset";
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { password: "", confirm: "" } });
  const mutation = useMutation({
    mutationFn: (values: z.infer<typeof schema>) => setOwnPassword(values.password),
    onSuccess: () => {
      toast({ title: t.saved, variant: "success" });
      router.replace("/admin");
    },
  });
  const errorCode = mutation.error instanceof ApiError ? mutation.error.code : "unknown";
  const errorMessage = errorCode in t.errors ? t.errors[errorCode as keyof typeof t.errors] : t.errors.unknown;
  const { errors } = form.formState;

  return (
    <Card className="w-full max-w-form">
      <CardHeader>
        <CardTitle as="h1" className="text-2xl">
          {isReset ? t.resetTitle : t.title}
        </CardTitle>
        <p className="text-muted">{t.description}</p>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit((values) => mutation.mutate(values))} noValidate className="flex flex-col gap-4">
          {mutation.isError && <Alert variant="danger">{errorMessage}</Alert>}
          <FormField label={t.password} hint={t.hint} required error={errors.password?.message}>
            <Input {...form.register("password")} type="password" autoComplete="new-password" />
          </FormField>
          <FormField label={t.confirm} required error={errors.confirm?.message}>
            <Input {...form.register("confirm")} type="password" autoComplete="new-password" />
          </FormField>
          <Button type="submit" size="lg" loading={mutation.isPending || mutation.isSuccess}>
            {mutation.isPending || mutation.isSuccess ? t.submitting : t.submit}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
