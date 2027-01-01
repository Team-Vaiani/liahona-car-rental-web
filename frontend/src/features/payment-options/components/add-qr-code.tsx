"use client";

import { useEffect, useState } from "react";
import { MAX_INSTRUCTIONS_LENGTH, MAX_QR_IMAGE_BYTES, MAX_QR_NAME_LENGTH, QR_IMAGE_TYPES } from "@/api/payment-options";
import { Button, FormField, Input, Modal, Textarea } from "@/components/ui";
import { content } from "@/content";
import { usePaymentOptionMutations } from "../hooks/use-payment-options";

const t = content.admin.paymentOptions;

/** What is wrong with a picture of a QR code, or null. */
export function qrFileError(file: File): string | null {
  if (!(QR_IMAGE_TYPES as readonly string[]).includes(file.type)) return t.qr.wrongType;
  return file.size > MAX_QR_IMAGE_BYTES ? t.qr.tooLarge : null;
}

/** What is wrong with the name of a QR code, or null. `names` are the names of the others. */
export function qrNameError(name: string, names: string[]): string | null {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return t.own.nameRequired;
  if (name.trim().length > MAX_QR_NAME_LENGTH) return t.own.nameTooLong;
  return names.some((other) => other.toLowerCase() === wanted) ? t.own.nameTaken : null;
}

/** "Add QR Code" on the Payment Options page: a QR code with a name of the company's choice. */
export function AddQrCode({ names }: { names: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className="shrink-0 self-start sm:self-auto" onClick={() => setOpen(true)}>
        {t.own.add}
      </Button>
      {/* Mounted only while open, so it always starts empty. */}
      {open && <AddQrCodeDialog names={names} onClose={() => setOpen(false)} />}
    </>
  );
}

function AddQrCodeDialog({ names, onClose }: { names: string[]; onClose: () => void }) {
  const { addOwn } = usePaymentOptionMutations();
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [instructions, setInstructions] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const nameError = qrNameError(name, names);
  const fileError = file ? qrFileError(file) : t.own.pictureRequired;
  const instructionsError = instructions.trim().length > MAX_INSTRUCTIONS_LENGTH ? t.instructionsTooLong : null;

  function add() {
    setShowErrors(true);
    if (nameError || fileError || instructionsError || !file) return;
    addOwn.mutate({ name, file, instructions }, { onSuccess: onClose });
  }

  return (
    <Modal
      open
      onOpenChange={(next) => !next && !addOwn.isPending && onClose()}
      title={t.own.addTitle}
      description={t.own.addDescription}
      footer={
        <>
          <Button variant="outline" disabled={addOwn.isPending} onClick={onClose}>
            {content.admin.common.cancel}
          </Button>
          <Button loading={addOwn.isPending} onClick={add}>
            {t.own.add}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <FormField label={t.own.name} required hint={t.own.nameHint} error={showErrors ? (nameError ?? undefined) : undefined}>
          <Input value={name} autoComplete="off" onChange={(event) => setName(event.target.value)} />
        </FormField>
        <FormField
          label={t.own.picture}
          required
          hint={t.qr.hint}
          error={(showErrors || file) && fileError ? fileError : undefined}
        >
          <Input
            type="file"
            className="h-auto cursor-pointer py-2"
            accept={QR_IMAGE_TYPES.join(",")}
            onChange={(event) => {
              const picked = event.target.files?.[0] ?? null;
              setFile(picked);
              setPreview(picked && !qrFileError(picked) ? URL.createObjectURL(picked) : null);
            }}
          />
        </FormField>
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element -- the picture just chosen, not uploaded yet
          <img
            src={preview}
            alt={t.qr.alt(name.trim() || t.own.picture)}
            className="size-40 rounded-md border border-border bg-surface-muted object-contain"
          />
        )}
        <FormField label={t.instructionsLabel} hint={t.instructionsHint} error={instructionsError ?? undefined}>
          <Textarea value={instructions} rows={3} onChange={(event) => setInstructions(event.target.value)} />
        </FormField>
      </form>
    </Modal>
  );
}
