"use client";

import { useId, useRef, useState } from "react";
import { LOGO_TYPES, MAX_LOGO_BYTES, uploadLogoFile } from "@/api/site-content";
import { logoFileUrl } from "@/api/brand";
import { Button } from "@/components/ui";
import { content } from "@/content";
import { cn } from "@/lib/cn";
import type { LogoFile } from "@/lib/site-content";

const t = content.admin.website.branding;

type LogoError = keyof typeof t.errors;

/** Reads a picked file's size in pixels, which sets the logo's shape on the page. */
async function measure(file: File): Promise<{ width: number; height: number }> {
  if (!(file.type in LOGO_TYPES)) throw "notImage" satisfies LogoError;
  if (file.size > MAX_LOGO_BYTES) throw "tooLarge" satisfies LogoError;
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    throw "unreadable" satisfies LogoError;
  }
}

/**
 * One logo on the Branding tab: a preview on the background of the theme it is for, and Upload / Replace and
 * going back to the fallback. The file is uploaded as supplied straight away, and shows on the website once the
 * tab is saved.
 */
export function LogoField({
  label,
  hint,
  value,
  onChange,
  fallback,
  fallbackLabel,
  resetLabel,
  surface,
  square = false,
}: {
  label: string;
  hint: string;
  value: LogoFile | null;
  onChange: (file: LogoFile | null) => void;
  /** What shows while nothing is uploaded: a file on the website, or none (`fallbackLabel` says what is used). */
  fallback: string | null;
  fallbackLabel: string;
  /** The button that clears the upload. */
  resetLabel: string;
  /** The theme background the logo is previewed on. */
  surface: "light" | "dark";
  /** The link preview logo: previewed in a square box. */
  square?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const src = value ? logoFileUrl(value) : fallback;

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      onChange(await uploadLogoFile(file, await measure(file)));
    } catch (problem) {
      setError(typeof problem === "string" && problem in t.errors ? t.errors[problem as LogoError] : t.errors.upload);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span id={`${id}-label`} className="text-sm font-medium text-foreground">
          {label}
        </span>
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <div
          className={cn(
            "flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border-strong p-3",
            surface === "light" ? "bg-logo-on-light" : "bg-logo-on-dark",
            square ? "size-32" : "h-20 w-64 max-w-full",
          )}
        >
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element -- a preview of the file exactly as it is stored
            <img src={src} alt={t.preview(label)} className="max-h-full max-w-full object-contain" />
          ) : (
            <span className={cn("text-center text-xs", surface === "light" ? "text-logo-on-dark" : "text-logo-on-light")}>
              {fallbackLabel}
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <input
            ref={input}
            id={`${id}-file`}
            type="file"
            accept={Object.keys(LOGO_TYPES).join(",")}
            className="sr-only"
            aria-labelledby={`${id}-label`}
            aria-describedby={`${id}-hint`}
            onChange={(event) => pick(event.target.files?.[0])}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" loading={busy} onClick={() => input.current?.click()}>
              {value ? t.replace : t.upload}
            </Button>
            {value && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => onChange(null)}>
                {resetLabel}
              </Button>
            )}
          </div>
          <p className="text-sm text-muted">{value ? t.uploaded(value.width, value.height) : fallbackLabel}</p>
          {error && (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
