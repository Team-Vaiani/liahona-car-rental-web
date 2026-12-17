"use client";

import { useId, useRef, useState } from "react";
import { Button, ImageIcon } from "@/components/ui";
import { compressPhoto, type PhotoError } from "@/lib/image";

/** The formats the photo picker offers (saved as a JPEG after scaling down, see src/lib/image.ts). */
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** The picker's copy: the admin "Add review" dialog and the public review form each have their own. */
export interface ReviewPhotoPickerText {
  photo: string;
  choose: string;
  change: string;
  removePhoto: string;
  photoHint: string;
  previewAlt: string;
  wrongType: string;
  tooLarge: string;
  unreadable: string;
}

/**
 * Pick a review photo (scaled down in the browser), see it, replace or remove it. Used by the admin
 * "Add review" dialog and the public review form. The preview shows the whole photo, uncropped.
 */
export function ReviewPhotoPicker({
  text: t,
  photo,
  onChange,
}: {
  text: ReviewPhotoPickerText;
  photo: string | null;
  onChange: (photo: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  async function pick(file: File | undefined) {
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return setError(t.wrongType);
    setReading(true);
    setError(null);
    try {
      onChange(await compressPhoto(file));
    } catch (reason) {
      const code = typeof reason === "string" ? (reason as PhotoError) : "unreadable";
      setError(code === "tooLarge" ? t.tooLarge : code === "notImage" ? t.wrongType : t.unreadable);
    } finally {
      setReading(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <span id={`${id}-label`} className="font-medium">
        {t.photo}
      </span>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="grid aspect-video w-full shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-surface-muted sm:w-56">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview (data URL) of the chosen photo
            <img src={photo} alt={t.previewAlt} className="size-full object-contain" />
          ) : (
            <ImageIcon className="size-8 text-muted" aria-hidden="true" />
          )}
        </div>
        <div className="flex flex-col gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={PHOTO_TYPES.join(",")}
            aria-labelledby={`${id}-label`}
            tabIndex={-1}
            className="sr-only"
            onChange={(event) => pick(event.target.files?.[0])}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={reading}
              aria-describedby={`${id}-hint`}
              onClick={() => inputRef.current?.click()}
            >
              {photo ? t.change : t.choose}
            </Button>
            {photo && (
              <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
                {t.removePhoto}
              </Button>
            )}
          </div>
          <p id={`${id}-hint`} className="text-sm text-muted">
            {t.photoHint}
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
