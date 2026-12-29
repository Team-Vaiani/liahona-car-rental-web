"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Alert,
  AppleIcon,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  FormField,
  GoogleIcon,
  Input,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import { content } from "@/content";
import { LOGIN_PROVIDERS } from "@/lib/constants";
import { useCodeLogin, usePasswordLogin, useProviderLogin } from "../hooks/use-login";

const t = content.account.login;

/** Customer login: email and password, an email code, or the providers in LOGIN_PROVIDERS (Google, Apple). */
export function LoginForm() {
  const [tab, setTab] = useState("password");
  const password = usePasswordLogin();
  const code = useCodeLogin();
  const provider = useProviderLogin();
  const linkFailed = useSearchParams().get("error") === "link";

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
          {linkFailed && (
            <Alert variant="danger" highlight>
              {t.linkExpired}
            </Alert>
          )}
          {provider.errorCode && (
            <Alert variant="danger" highlight>
              {t.errors[provider.errorCode]}
            </Alert>
          )}
          {LOGIN_PROVIDERS.length > 0 && (
            <>
              <div className="flex flex-col gap-2">
                {LOGIN_PROVIDERS.includes("google") && (
                  <Button
                    variant="outline"
                    size="lg"
                    disabled={provider.isBusy}
                    loading={provider.busyProvider === "google"}
                    onClick={() => provider.login("google")}
                  >
                    <GoogleIcon />
                    {t.google}
                  </Button>
                )}
                {LOGIN_PROVIDERS.includes("apple") && (
                  <Button
                    variant="outline"
                    size="lg"
                    disabled={provider.isBusy}
                    loading={provider.busyProvider === "apple"}
                    onClick={() => provider.login("apple")}
                  >
                    <AppleIcon />
                    {t.apple}
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-3 text-sm text-muted" aria-hidden="true">
                <span className="h-px flex-1 bg-border" />
                {t.or}
                <span className="h-px flex-1 bg-border" />
              </div>
            </>
          )}

          <Tabs value={tab} onValueChange={setTab}>
            <TabsList aria-label={t.methodsLabel}>
              <TabsTrigger value="password">{t.tabPassword}</TabsTrigger>
              <TabsTrigger value="code">{t.tabCode}</TabsTrigger>
            </TabsList>

            <TabsContent value="password">
              <form onSubmit={password.onSubmit} noValidate className="flex flex-col gap-4">
                {password.errorCode && (
                  <Alert variant="danger" highlight>
                    {t.errors[password.errorCode]}
                  </Alert>
                )}
                <FormField label={t.email} required error={password.form.formState.errors.email?.message}>
                  <Input {...password.form.register("email")} type="email" autoComplete="username" />
                </FormField>
                <FormField label={t.password} required error={password.form.formState.errors.password?.message}>
                  <Input {...password.form.register("password")} type="password" autoComplete="current-password" />
                </FormField>
                <Button asChild variant="link" className="-mt-2 self-end text-sm">
                  <Link href="/forgot-password">{t.forgotPassword}</Link>
                </Button>
                <Button type="submit" size="lg" variant="accent" loading={password.isSubmitting}>
                  {password.isSubmitting ? t.submitting : t.submit}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="code">
              {code.sentTo === null ? (
                <form onSubmit={code.onSendCode} noValidate className="flex flex-col gap-4">
                  {code.errorCode && (
                    <Alert variant="danger" highlight>
                      {t.errors[code.errorCode]}
                    </Alert>
                  )}
                  <FormField label={t.email} required error={code.emailForm.formState.errors.email?.message}>
                    <Input {...code.emailForm.register("email")} type="email" autoComplete="email" />
                  </FormField>
                  <Button type="submit" size="lg" variant="accent" loading={code.isSending}>
                    {code.isSending ? t.sendingCode : t.sendCode}
                  </Button>
                </form>
              ) : (
                <form onSubmit={code.onVerify} noValidate className="flex flex-col gap-4">
                  <p role="status">{t.codeSent(code.sentTo)}</p>
                  {code.errorCode && (
                    <Alert variant="danger" highlight>
                      {t.errors[code.errorCode]}
                    </Alert>
                  )}
                  <FormField label={t.code} required error={code.codeForm.formState.errors.code?.message}>
                    <Input {...code.codeForm.register("code")} inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
                  </FormField>
                  <Button type="submit" size="lg" variant="accent" loading={code.isVerifying}>
                    {code.isVerifying ? t.submitting : t.verify}
                  </Button>
                  <Button type="button" variant="link" className="self-start" onClick={code.changeEmail}>
                    {t.changeEmail}
                  </Button>
                </form>
              )}
            </TabsContent>
          </Tabs>

          <p className="text-sm">
            {t.noAccountYet}{" "}
            <Link href="/signup" className="underline underline-offset-4">
              {t.signupLink}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
