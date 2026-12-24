"use client";

import { useId, useRef, useState } from "react";
import { pictureUrl, uploadSitePhoto } from "@/api/site-content";
import { Button, ImageIcon } from "@/components/ui";
import { content } from "@/content";
import { compressPhoto, type PhotoError } from "@/lib/image";
import type { Picture } from "@/lib/site-content";

const t = content.admin.website.photo;

/**
 * Picking a photo for the website (a team member, the office, a tour): it is scaled down and uploaded straight
 * away, and shows on the website once the part is saved.
 */
export function PhotoField({
  label,
  value,
  onChange,
  folder,
  alt,
}: {
  label: string;
  value: Picture;
  onChange: (picture: Picture) => void;
  folder: "team" | "contact" | "tours";
  /** Describes the photo for screen readers. */
  alt: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = pictureUrl(value);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const photo = await compressPhoto(file);
      onChange(await uploadSitePhoto(photo, folder));
    } catch (problem) {
      setError(typeof problem === "string" && problem in t.errors ? t.errors[problem as PhotoError] : t.errors.upload);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <span id={`${id}-label`} className="text-sm font-medium text-foreground">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-placeholder text-placeholder-foreground">
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element -- a preview of the picture exactly as it is stored
            <img src={url} alt={alt} className="size-full object-cover" />
          ) : (
            <span className="flex flex-col items-center gap-1 p-1 text-center text-xs">
              <ImageIcon aria-hidden="true" />
              {t.none}
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <input
            ref={input}
            id={`${id}-file`}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            aria-labelledby={`${id}-label`}
            aria-describedby={`${id}-hint`}
            onChange={(event) => pick(event.target.files?.[0])}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" loading={busy} onClick={() => input.current?.click()}>
              {url ? t.replace : t.upload}
            </Button>
            {url && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => onChange(null)}>
                {t.remove}
              </Button>
            )}
          </div>
          <p id={`${id}-hint`} className="text-sm text-muted">
            {t.hint}
          </p>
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
