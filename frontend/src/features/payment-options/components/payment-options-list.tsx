"use client";

import { useId, useRef, useState } from "react";
import { MAX_INSTRUCTIONS_LENGTH, QR_IMAGE_TYPES } from "@/api/payment-options";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Alert,
  Badge,
  Button,
  ConfirmModal,
  ErrorState,
  FormField,
  ImageIcon,
  Input,
  Skeleton,
  Switch,
  Textarea,
} from "@/components/ui";
import { content } from "@/content";
import { isQrOption } from "@/lib/payment-options";
import { ONLINE_PAYMENTS } from "@/lib/site";
import type { PaymentOption } from "@/types";
import { usePaymentOptionMutations, usePaymentOptions } from "../hooks/use-payment-options";
import { AddQrCode, qrFileError, qrNameError } from "./add-qr-code";

const t = content.admin.paymentOptions;
/** The QR codes are how customers pay while online payments are off, and otherwise only the fallback. */
const words = ONLINE_PAYMENTS ? { ...t, withCode: t.qr.withCode } : { ...t, ...t.offline };

/**
 * The admin Payment Options page: whether customers may pay a down payment (paying in full is always
 * offered), and the company's own QR codes: how customers pay while online payments are off, or when
 * paying online fails.
 */
export function PaymentOptionsList() {
  const options = usePaymentOptions();
  const downPayment = options.data?.find((option) => option.method === "pay_at_pickup");
  const qrOptions = options.data?.filter(isQrOption) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1>{t.title}</h1>
        <p className="max-w-narrow text-lg text-muted">{words.description}</p>
      </div>

      <Alert variant="info" title={t.howTitle} className="max-w-narrow">
        <ul className="list-disc pl-5">
          {words.howSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ul>
      </Alert>

      {options.isError ? (
        <ErrorState onRetry={() => options.refetch()} />
      ) : options.isPending ? (
        <div className="flex flex-col gap-3" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : (
        <>
          <section aria-labelledby="payment-plans-heading" className="flex flex-col gap-3">
            <h2 id="payment-plans-heading" className="text-xl">
              {t.plansTitle}
            </h2>
            <Accordion>
              {downPayment && (
                <AccordionItem value="pay_at_pickup">
                  <AccordionTrigger aside={<ShownBadge shown={downPayment.enabled} />}>{t.labels.pay_at_pickup}</AccordionTrigger>
                  <AccordionContent className="flex flex-col gap-6">
                    <EnabledSwitch option={downPayment} label={t.labels.pay_at_pickup} />
                    <p className="text-sm text-muted">{t.payAtPickupNote}</p>
                  </AccordionContent>
                </AccordionItem>
              )}
              <AccordionItem value="full">
                <AccordionTrigger aside={<Badge variant="success">{t.badges.always}</Badge>}>{t.labels.full}</AccordionTrigger>
                <AccordionContent>
                  <p className="text-sm text-muted">{t.fullNote}</p>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </section>

          <section aria-labelledby="payment-qr-heading" className="flex flex-col gap-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex flex-col gap-1">
                <h2 id="payment-qr-heading" className="text-xl">
                  {words.qrTitle}
                </h2>
                <p className="max-w-narrow text-muted">{words.qrDescription}</p>
              </div>
              <AddQrCode names={qrOptions.map((option) => option.name)} />
            </div>
            <Accordion>
              {qrOptions.map((option) => (
                <QrItem key={option.key} option={option} names={qrOptions.filter((o) => o !== option).map((o) => o.name)} />
              ))}
            </Accordion>
          </section>
        </>
      )}
    </div>
  );
}

function ShownBadge({ shown }: { shown: boolean }) {
  return <Badge variant={shown ? "success" : "neutral"}>{shown ? t.badges.on : t.badges.off}</Badge>;
}

/** One of the company's QR codes: offered or not, the picture, and the instructions shown with it. */
function QrItem({ option, names }: { option: PaymentOption; names: string[] }) {
  const label = option.name;

  return (
    <AccordionItem value={option.key}>
      <AccordionTrigger
        aside={
          <>
            {option.qrImageUrl && <Badge variant="info">{t.badges.qr}</Badge>}
            <ShownBadge shown={option.enabled && option.qrImageUrl !== null} />
          </>
        }
      >
        {label}
      </AccordionTrigger>
      <AccordionContent className="flex flex-col gap-6">
        <EnabledSwitch option={option} label={label} qr />
        <QrCode option={option} label={label} />
        <Instructions key={option.instructions} option={option} />
        {option.method === "other" && <OwnQrCode key={option.name} option={option} names={names} />}
      </AccordionContent>
    </AccordionItem>
  );
}

function EnabledSwitch({ option, label, qr = false }: { option: PaymentOption; label: string; qr?: boolean }) {
  const { setEnabled } = usePaymentOptionMutations();
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <Switch
        id={id}
        checked={option.enabled}
        disabled={setEnabled.isPending}
        aria-describedby={`${id}-hint`}
        onCheckedChange={(enabled) => setEnabled.mutate({ option, enabled })}
      />
      <div className="flex flex-col gap-0.5">
        <label htmlFor={id} className="font-medium">
          {qr ? t.qrEnabledLabel(label) : t.enabledLabel(label)}
        </label>
        <p id={`${id}-hint`} className="text-sm text-muted">
          {qr ? (option.enabled ? words.qrEnabledHint : t.qrDisabledHint) : option.enabled ? t.enabledHint : t.disabledHint}
        </p>
      </div>
    </div>
  );
}

/** The company's own QR code for this method: upload, replace or remove the picture. */
function QrCode({ option, label }: { option: PaymentOption; label: string }) {
  const { uploadQr, removeQr } = usePaymentOptionMutations();
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const [fileError, setFileError] = useState<string | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);

  function pick(file: File | undefined) {
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    const error = qrFileError(file);
    setFileError(error);
    if (!error) uploadQr.mutate({ option, file });
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 id={`${id}-heading`} className="text-base font-semibold">
          {t.qr.title}
        </h3>
        <p className="text-sm text-muted">{option.qrImageUrl ? words.withCode(label) : t.qr.withoutCode(label)}</p>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="grid size-48 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-surface-muted">
          {option.qrImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- the owner's own picture from Supabase Storage, shown as it is
            <img src={option.qrImageUrl} alt={t.qr.alt(label)} className="size-full object-contain" />
          ) : (
            <ImageIcon className="size-8 text-muted" aria-hidden="true" />
          )}
        </div>
        <div className="flex flex-col gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={QR_IMAGE_TYPES.join(",")}
            aria-label={`${t.qr.title}: ${label}`}
            tabIndex={-1}
            className="sr-only"
            onChange={(event) => pick(event.target.files?.[0])}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant={option.qrImageUrl ? "outline" : "primary"}
              size="sm"
              loading={uploadQr.isPending}
              aria-describedby={`${id}-hint`}
              onClick={() => inputRef.current?.click()}
            >
              {option.qrImageUrl ? t.qr.replace : t.qr.upload}
              <span className="sr-only"> ({label})</span>
            </Button>
            {option.qrImageUrl && (
              <Button variant="ghost" size="sm" disabled={uploadQr.isPending} onClick={() => setConfirmingRemove(true)}>
                {t.qr.remove}
                <span className="sr-only"> ({label})</span>
              </Button>
            )}
          </div>
          <p id={`${id}-hint`} className="text-sm text-muted">
            {t.qr.hint}
          </p>
          {fileError && (
            <p role="alert" className="text-sm font-medium text-danger">
              {fileError}
            </p>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmingRemove}
        onOpenChange={setConfirmingRemove}
        title={t.qr.removeTitle(label)}
        description={t.qr.removeDescription(label)}
        confirmLabel={t.qr.remove}
        cancelLabel={content.admin.common.cancel}
        loading={removeQr.isPending}
        onConfirm={() => removeQr.mutate(option, { onSettled: () => setConfirmingRemove(false) })}
      />
    </section>
  );
}

/** The text shown with the QR code (account name and number, what to write in the message). */
function Instructions({ option }: { option: PaymentOption }) {
  const { setInstructions } = usePaymentOptionMutations();
  const [text, setText] = useState(option.instructions);
  const tooLong = text.trim().length > MAX_INSTRUCTIONS_LENGTH;
  const changed = text.trim() !== option.instructions;

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!tooLong && changed) setInstructions.mutate({ option, instructions: text });
      }}
    >
      <FormField label={t.instructionsLabel} hint={t.instructionsHint} error={tooLong ? t.instructionsTooLong : undefined}>
        <Textarea value={text} rows={3} onChange={(event) => setText(event.target.value)} />
      </FormField>
      <div>
        <Button type="submit" variant="outline" size="sm" disabled={!changed || tooLong} loading={setInstructions.isPending}>
          {t.instructionsSave}
        </Button>
      </div>
    </form>
  );
}

/** Renaming or deleting a QR code the company added itself. */
function OwnQrCode({ option, names }: { option: PaymentOption; names: string[] }) {
  const { renameOwn, deleteOwn } = usePaymentOptionMutations();
  const [name, setName] = useState(option.name);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const error = qrNameError(name, names);
  const changed = name.trim() !== option.name;

  return (
    <>
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!error && changed) renameOwn.mutate({ option, name });
        }}
      >
        <FormField label={t.own.name} hint={t.own.nameHint} error={error ?? undefined}>
          <Input value={name} autoComplete="off" onChange={(event) => setName(event.target.value)} />
        </FormField>
        <div>
          <Button type="submit" variant="outline" size="sm" disabled={!changed || error !== null} loading={renameOwn.isPending}>
            {t.own.rename}
          </Button>
        </div>
      </form>

      <div className="border-t border-border pt-6">
        <Button variant="danger" size="sm" onClick={() => setConfirmingDelete(true)}>
          {t.own.delete}
          <span className="sr-only"> ({option.name})</span>
        </Button>
      </div>
      <ConfirmModal
        open={confirmingDelete}
        onOpenChange={setConfirmingDelete}
        title={t.own.deleteTitle(option.name)}
        description={t.own.deleteDescription}
        confirmLabel={t.own.delete}
        cancelLabel={content.admin.common.cancel}
        loading={deleteOwn.isPending}
        onConfirm={() => deleteOwn.mutate(option, { onSettled: () => setConfirmingDelete(false) })}
      />
    </>
  );
}
