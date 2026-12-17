"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { MAX_RENTAL_CAPTION_LENGTH, MAX_RENTAL_PHOTO_BYTES } from "@/api/rental-photos";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  ConfirmModal,
  EmptyState,
  ErrorState,
  FieldGroup,
  FormField,
  ImageIcon,
  Input,
  Modal,
  NewTabLink,
  RadioGroup,
  Select,
  Skeleton,
  Switch,
  Textarea,
} from "@/components/ui";
import { content } from "@/content";
import { compressPhoto, MAX_PHOTO_BYTES, type PhotoError } from "@/lib/image";
import type { RentalPhoto, RentalPhotoSection } from "@/types";
import { useAdminRentalPhotos, useRentalPhotoMutations } from "../hooks/use-rental-photos";

const t = content.admin.website.rentals;
/** The formats the photo picker offers. */
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
/** The home page sections, in the order the website shows them. */
const SECTIONS: RentalPhotoSection[] = ["tours", "renters"];

/**
 * Website editor → Renter photos: the photos in the home page's two carousels, "Group Tours & Guests" and
 * "Car Renters with Actual Units", listed under the section each is in. Staff add a photo to a section, move
 * it to the other one, edit what each one is described as, switch each one on or off for the website (like
 * the Reviews page) or delete it. Changes show straight away; there is nothing to save. The website shows the photos switched on, newest first.
 */
export function RentalPhotosEditor() {
  const { data, isError, refetch } = useAdminRentalPhotos();
  const { remove } = useRentalPhotoMutations();
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<RentalPhoto | null>(null);
  const [editing, setEditing] = useState<RentalPhoto | null>(null);

  return (
    <Card as="section" aria-labelledby="rental-photos-title" className="max-w-5xl gap-5 p-5 md:p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-1">
          <h2 id="rental-photos-title" className="text-xl">
            {t.title}
          </h2>
          <p className="max-w-narrow text-muted">{t.description}</p>
        </div>
        <Button className="self-start" onClick={() => setAdding(true)}>
          {t.add.button}
        </Button>
      </div>

      {isError && !data ? (
        <ErrorState onRetry={() => refetch()} />
      ) : !data ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4" aria-hidden="true">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="aspect-square" />
          ))}
        </div>
      ) : data.length === 0 ? (
        <EmptyState title={t.emptyTitle} description={t.emptyDescription} />
      ) : (
        SECTIONS.map((section) => {
          const photos = data.filter((photo) => photo.section === section);
          const headingId = `rental-photos-${section}`;
          return (
            <section key={section} aria-labelledby={headingId} className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-3 border-b border-border pb-2">
                <h3 id={headingId} className="text-lg">
                  {t.sections[section]}
                </h3>
                <span className="text-sm text-muted">{t.sectionCount(photos.length)}</span>
              </div>
              {photos.length === 0 ? (
                <p className="text-sm text-muted">{t.sectionEmpty}</p>
              ) : (
                <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                  {photos.map((photo) => (
                    <PhotoCard
                      key={photo.id}
                      photo={photo}
                      name={photo.caption || t.photoNumber(data.length - data.indexOf(photo))}
                      onEdit={() => setEditing(photo)}
                      onDelete={() => setDeleting(photo)}
                    />
                  ))}
                </ul>
              )}
            </section>
          );
        })
      )}

      <NewTabLink href="/#rentals-tours-heading" className="self-start text-sm">
        {content.admin.website.viewPage}
      </NewTabLink>

      <Modal open={adding} onOpenChange={setAdding} title={t.add.title} description={t.add.description} size="lg">
        {/* Mounted only while the dialog is open, so it always starts empty. */}
        <AddRentalPhotoForm onClose={() => setAdding(false)} />
      </Modal>
      <Modal
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title={t.edit.title}
        description={t.edit.description}
        size="lg"
      >
        {/* Mounted only while the dialog is open, so it always starts from the saved description. */}
        {editing && <EditCaptionForm photo={editing} onClose={() => setEditing(null)} />}
      </Modal>
      <ConfirmModal
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t.deleteTitle}
        description={t.deleteDescription}
        confirmLabel={t.delete}
        cancelLabel={content.admin.common.cancel}
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
      />
    </Card>
  );
}

/** One photo in the list: the photo, its description, the section it is in, its show/hide switch and Delete. */
function PhotoCard({ photo, name, onEdit, onDelete }: { photo: RentalPhoto; name: string; onEdit: () => void; onDelete: () => void }) {
  const { setPublished, setSection } = useRentalPhotoMutations();
  return (
    <li className="flex flex-col gap-2">
      <div className="aspect-portrait overflow-hidden rounded-md border border-border bg-surface-muted">
        {/* eslint-disable-next-line @next/next/no-img-element -- staff's own photo from Supabase Storage, shown as it is */}
        <img src={photo.photoUrl} alt={photo.caption || t.defaultAlt} className="size-full object-contain" />
      </div>
      <p className={photo.caption ? "line-clamp-2 text-sm" : "text-sm text-muted"}>{photo.caption || t.noCaption}</p>
      <Button variant="outline" size="sm" className="mt-auto self-start" aria-label={t.editDescriptionLabel(name)} onClick={onEdit}>
        {t.editDescription}
      </Button>
      <Select
        aria-label={t.sectionSelect(name)}
        value={photo.section}
        disabled={setSection.isPending}
        onChange={(event) => setSection.mutate({ id: photo.id, section: event.target.value as RentalPhotoSection })}
      >
        {SECTIONS.map((section) => (
          <option key={section} value={section}>
            {t.sections[section]}
          </option>
        ))}
      </Select>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Switch
            aria-label={t.showSwitch(name)}
            checked={photo.published}
            disabled={setPublished.isPending}
            onCheckedChange={(published) => setPublished.mutate({ id: photo.id, published })}
          />
          <span className="text-sm">{photo.published ? t.shown : t.hidden}</span>
        </div>
        <Button variant="ghost" size="sm" aria-label={t.deleteLabel(name)} onClick={onDelete}>
          {t.delete}
        </Button>
      </div>
    </li>
  );
}

/** The "Edit description" dialog: the photo and what it shows. */
function EditCaptionForm({ photo, onClose }: { photo: RentalPhoto; onClose: () => void }) {
  const { setCaption } = useRentalPhotoMutations();
  const [caption, setCaptionText] = useState(photo.caption);
  const tooLong = caption.trim().length > MAX_RENTAL_CAPTION_LENGTH;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (tooLong) return;
    setCaption.mutate({ id: photo.id, caption }, { onSuccess: onClose });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {setCaption.isError && <Alert variant="danger">{content.admin.common.saveError}</Alert>}

      <div className="aspect-portrait w-32 overflow-hidden rounded-md border border-border bg-surface-muted sm:w-40">
        {/* eslint-disable-next-line @next/next/no-img-element -- staff's own photo from Supabase Storage, shown as it is */}
        <img src={photo.photoUrl} alt="" className="size-full object-contain" />
      </div>

      <FormField label={t.add.caption} hint={t.add.captionHint} error={tooLong ? t.add.captionTooLong : undefined}>
        <Textarea value={caption} onChange={(e) => setCaptionText(e.target.value)} placeholder={t.add.captionPlaceholder} rows={3} />
      </FormField>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          {content.admin.common.cancel}
        </Button>
        <Button type="submit" loading={setCaption.isPending}>
          {t.edit.submit}
        </Button>
      </div>
    </form>
  );
}

/** The "Add photo" dialog: the photo, what it shows, which home page section it goes in, and whether the website shows it. */
function AddRentalPhotoForm({ onClose }: { onClose: () => void }) {
  const { add } = useRentalPhotoMutations();
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [caption, setCaption] = useState("");
  const [published, setPublished] = useState(true);
  const [section, setSection] = useState<RentalPhotoSection>("renters");
  const [missingPhoto, setMissingPhoto] = useState(false);
  const tooLong = caption.trim().length > MAX_RENTAL_CAPTION_LENGTH;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!photo) return setMissingPhoto(true);
    if (tooLong) return;
    add.mutate({ photo, caption, published, section }, { onSuccess: onClose });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {add.isError && <Alert variant="danger">{content.admin.common.saveError}</Alert>}

      <PhotoPicker
        photo={photo}
        onChange={(next) => {
          setPhoto(next);
          setMissingPhoto(false);
        }}
        error={missingPhoto ? t.add.photoMissing : null}
      />

      <FormField label={t.add.caption} hint={t.add.captionHint} error={tooLong ? t.add.captionTooLong : undefined}>
        <Input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder={t.add.captionPlaceholder} autoComplete="off" />
      </FormField>

      <FieldGroup label={t.add.section}>
        <RadioGroup
          name="rental-photo-section"
          options={SECTIONS.map((value) => ({ value, label: t.sections[value] }))}
          value={section}
          onValueChange={(value) => setSection(value as RentalPhotoSection)}
        />
      </FieldGroup>

      <Checkbox label={t.add.published} checked={published} onChange={(e) => setPublished(e.target.checked)} />

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          {content.admin.common.cancel}
        </Button>
        <Button type="submit" loading={add.isPending}>
          {t.add.submit}
        </Button>
      </div>
    </form>
  );
}

/**
 * Pick a photo, see it, replace it. It is stored exactly as picked; only a photo over the storage limit
 * (5 MB) is scaled down to a JPEG first (src/lib/image.ts).
 */
function PhotoPicker({ photo, onChange, error }: { photo: Blob | null; onChange: (photo: Blob | null) => void; error: string | null }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const [problem, setProblem] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  function show(next: Blob | null) {
    if (preview) URL.revokeObjectURL(preview);
    setPreview(next ? URL.createObjectURL(next) : null);
    onChange(next);
  }

  async function pick(file: File | undefined) {
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return setProblem(t.add.wrongType);
    if (file.size > MAX_PHOTO_BYTES) return setProblem(t.add.tooLarge);
    setProblem(null);
    if (file.size <= MAX_RENTAL_PHOTO_BYTES) return show(file);
    setReading(true);
    try {
      show(await (await fetch(await compressPhoto(file))).blob());
    } catch (reason) {
      const code = typeof reason === "string" ? (reason as PhotoError) : "unreadable";
      setProblem(code === "tooLarge" ? t.add.tooLarge : code === "notImage" ? t.add.wrongType : t.add.unreadable);
    } finally {
      setReading(false);
    }
  }

  const message = problem ?? error;

  return (
    <div className="flex flex-col gap-2">
      <span id={`${id}-label`} className="font-medium">
        {t.add.photo}
      </span>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="grid aspect-portrait w-full shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-surface-muted sm:w-40">
          {photo && preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview of the chosen photo
            <img src={preview} alt={t.add.previewAlt} className="size-full object-contain" />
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
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            loading={reading}
            aria-describedby={`${id}-hint`}
            onClick={() => inputRef.current?.click()}
          >
            {photo ? t.add.change : t.add.choose}
          </Button>
          <p id={`${id}-hint`} className="text-sm text-muted">
            {t.add.photoHint}
          </p>
          {message && (
            <p role="alert" className="text-sm font-medium text-danger">
              {message}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
