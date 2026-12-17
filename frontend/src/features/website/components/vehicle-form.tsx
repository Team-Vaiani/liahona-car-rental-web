"use client";

import { useRef, useState, type FormEvent } from "react";
import { MAX_VEHICLE_PHOTO_BYTES, uploadVehiclePhoto } from "@/api/vehicle-editor";
import {
  Alert,
  Button,
  Card,
  ChevronLeftIcon,
  ConfirmModal,
  FieldGroup,
  FormField,
  Input,
  NewTabLink,
  RadioGroup,
  Select,
} from "@/components/ui";
import { content } from "@/content";
import { VEHICLE_CATEGORIES, VEHICLE_STATUSES } from "@/lib/constants";
import { compressPhoto, MAX_PHOTO_BYTES } from "@/lib/image";
import { ratioOf, SLUG_PATTERN, slugify } from "@/lib/trips";
import { cleanVehicle, emptyVehicle, MAX_DAILY_RATE, MAX_SEATS, MIN_DAILY_RATE, needsSeats, vehicleInputOf, type VehicleInput, type VehiclePhoto } from "@/lib/vehicles";
import type { Vehicle } from "@/types";
import { VehicleTagChip } from "@/features/vehicles/components/vehicle-tags";
import { cn } from "@/lib/cn";
import { MAX_TAGS_PER_VEHICLE, TAG_COLOR_CLASS } from "@/lib/vehicle-tags";
import { useVehicleMutations, useVehicleTags } from "../hooks/use-vehicle-editor";
import { RichTextEditor } from "./rich-text-editor";

const t = content.admin.website.vehicles.form;
const photoErrors = content.admin.website.trips.form.photoErrors;
/** The formats the photo picker offers (the site-images bucket takes these). */
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

type Errors = Record<string, string>;
type Update = (change: Partial<VehicleInput>) => void;

const WHOLE_NUMBER = /^\d{1,7}$/;

function validate(draft: VehicleInput, priceText: string, seatsText: string): Errors {
  const errors: Errors = {};
  if (!draft.name.trim()) errors.name = content.admin.website.required;
  if (!SLUG_PATTERN.test(draft.slug)) errors.slug = draft.slug ? t.slugInvalid : content.admin.website.required;
  const price = Number(priceText.trim());
  if (!WHOLE_NUMBER.test(priceText.trim()) || price < MIN_DAILY_RATE || price > MAX_DAILY_RATE) errors.price = t.priceInvalid;
  if (needsSeats(draft.category)) {
    const seats = Number(seatsText.trim());
    if (!WHOLE_NUMBER.test(seatsText.trim()) || seats < 1 || seats > MAX_SEATS) errors.seats = t.seatsInvalid;
  }
  return errors;
}

/** Moves item `from` one place up (-1) or down (+1). */
function move<T>(items: T[], from: number, by: -1 | 1): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(from + by, 0, item);
  return next;
}

/**
 * One vehicle type's form: everything its page on the website shows, saved together with Save (and "Undo
 * changes"), like the other parts of the Website editor. A new vehicle gets its web address from its name
 * until staff change it, and starts hidden (Inactive). Photos upload as soon as they are picked and show on the
 * website once the vehicle is saved.
 */
export function VehicleForm({
  vehicle,
  onClose,
  onCreated,
}: {
  vehicle: Vehicle | null;
  onClose: () => void;
  onCreated: (vehicle: Vehicle) => void;
}) {
  const { save } = useVehicleMutations();
  const saved = vehicle ? vehicleInputOf(vehicle) : null;
  const start = saved ?? emptyVehicle();
  const [draft, setDraft] = useState<VehicleInput>(start);
  const [base, setBase] = useState<VehicleInput | null>(saved);
  const [priceText, setPriceText] = useState(saved ? String(saved.pricePerDay) : "");
  const [seatsText, setSeatsText] = useState(start.seats === null ? "" : String(start.seats));
  const [slugEdited, setSlugEdited] = useState(Boolean(vehicle));
  // Bumped to rebuild the description editor (it keeps its own copy while typing) after Undo or a save.
  const [version, setVersion] = useState(0);
  const [showErrors, setShowErrors] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // A save brings back the saved vehicle: start again from it.
  if (saved && JSON.stringify(saved) !== JSON.stringify(base)) {
    setBase(saved);
    setDraft(saved);
    setPriceText(String(saved.pricePerDay));
    setSeatsText(saved.seats === null ? "" : String(saved.seats));
    setVersion((n) => n + 1);
    setShowErrors(false);
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(start) || (!saved && priceText !== "");
  const errors = validate(draft, priceText, seatsText);
  const shown = showErrors ? errors : {};
  const update: Update = (change) => setDraft((current) => ({ ...current, ...change }));

  function submit(event: FormEvent) {
    event.preventDefault();
    if (Object.keys(errors).length > 0) {
      setShowErrors(true);
      return;
    }
    const input = cleanVehicle({
      ...draft,
      pricePerDay: Number(priceText.trim()),
      seats: needsSeats(draft.category) ? Number(seatsText.trim()) : null,
    });
    save.mutate({ id: vehicle?.id ?? null, input, before: saved }, { onSuccess: (result) => !vehicle && onCreated(result) });
  }

  function undo() {
    setDraft(start);
    setPriceText(saved ? String(saved.pricePerDay) : "");
    setSeatsText(start.seats === null ? "" : String(start.seats));
    setSlugEdited(Boolean(vehicle));
    setVersion((n) => n + 1);
    setShowErrors(false);
  }

  const setDetail = (index: number, change: Partial<VehicleInput["details"][number]>) =>
    update({ details: draft.details.map((row, i) => (i === index ? { ...row, ...change } : row)) });

  return (
    <form noValidate onSubmit={submit} className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Button variant="ghost" size="sm" className="self-start" onClick={() => (dirty ? setLeaving(true) : onClose())}>
          <ChevronLeftIcon className="size-4" aria-hidden="true" />
          {t.back}
        </Button>
        <h2 className="text-2xl">{vehicle ? vehicle.name : t.newTitle}</h2>
      </div>

      {save.isError && <Alert variant="danger">{content.admin.common.saveError}</Alert>}

      <Card as="section" aria-labelledby="vehicle-basics" className="gap-5 p-5 md:p-6">
        <h3 id="vehicle-basics" className="text-xl">
          {t.basicsTitle}
        </h3>
        <FormField label={t.name} hint={t.nameHint} required error={shown.name}>
          <Input
            value={draft.name}
            autoComplete="off"
            onChange={(e) => update({ name: e.target.value, ...(slugEdited ? {} : { slug: slugify(e.target.value) }) })}
          />
        </FormField>
        <FormField label={t.slug} hint={t.slugHint(draft.slug)} required error={shown.slug}>
          <Input
            value={draft.slug}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              setSlugEdited(true);
              update({ slug: e.target.value.toLowerCase().replace(/\s+/g, "-") });
            }}
          />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={t.category} hint={t.categoryHint}>
            <Select value={draft.category} onChange={(e) => update({ category: e.target.value as VehicleInput["category"] })}>
              {VEHICLE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {content.enums.vehicleCategory[category]}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField
            label={t.seats}
            hint={needsSeats(draft.category) ? t.seatsHint : t.seatsMotorcycle}
            required={needsSeats(draft.category)}
            error={shown.seats}
          >
            <Input
              inputMode="numeric"
              autoComplete="off"
              disabled={!needsSeats(draft.category)}
              value={needsSeats(draft.category) ? seatsText : ""}
              onChange={(e) => {
                setSeatsText(e.target.value);
                if (WHOLE_NUMBER.test(e.target.value.trim())) update({ seats: Number(e.target.value.trim()) });
              }}
            />
          </FormField>
        </div>
        <FormField label={t.price} hint={t.priceHint} required error={shown.price}>
          <Input
            inputMode="numeric"
            autoComplete="off"
            value={priceText}
            onChange={(e) => {
              setPriceText(e.target.value);
              if (WHOLE_NUMBER.test(e.target.value.trim())) update({ pricePerDay: Number(e.target.value.trim()) });
            }}
          />
        </FormField>
        <FieldGroup label={t.status}>
          <RadioGroup
            name="vehicle-status"
            value={draft.status}
            onValueChange={(status) => update({ status: status as VehicleInput["status"] })}
            options={VEHICLE_STATUSES.map((status) => ({ value: status, label: t.statuses[status] }))}
          />
        </FieldGroup>
      </Card>

      <Card as="section" aria-labelledby="vehicle-tags" className="gap-5 p-5 md:p-6">
        <div className="flex flex-col gap-1">
          <h3 id="vehicle-tags" className="text-xl">
            {t.tagsTitle}
          </h3>
          <p className="text-sm text-muted">{t.tagsHint}</p>
        </div>
        <TagsField tagIds={draft.tagIds} onChange={(tagIds) => update({ tagIds })} />
      </Card>

      <Card as="section" aria-labelledby="vehicle-details" className="gap-5 p-5 md:p-6">
        <div className="flex flex-col gap-1">
          <h3 id="vehicle-details" className="text-xl">
            {t.detailsTitle}
          </h3>
          <p className="text-sm text-muted">{t.detailsHint}</p>
        </div>
        {draft.details.length > 0 && (
          <ol className="flex flex-col gap-3">
            {draft.details.map((row, index) => (
              <li key={index} className="flex flex-col gap-3 rounded-md border border-border p-4">
                <h4 className="text-sm font-semibold">{t.detail(index + 1)}</h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label={t.detailLabel}>
                    <Input value={row.label} autoComplete="off" onChange={(e) => setDetail(index, { label: e.target.value })} />
                  </FormField>
                  <FormField label={t.detailValue}>
                    <Input value={row.value} autoComplete="off" onChange={(e) => setDetail(index, { value: e.target.value })} />
                  </FormField>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`${t.moveUp}: ${t.detail(index + 1)}`}
                    disabled={index === 0}
                    onClick={() => update({ details: move(draft.details, index, -1) })}
                  >
                    {t.moveUp}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`${t.moveDown}: ${t.detail(index + 1)}`}
                    disabled={index === draft.details.length - 1}
                    onClick={() => update({ details: move(draft.details, index, 1) })}
                  >
                    {t.moveDown}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger"
                    aria-label={`${t.remove}: ${t.detail(index + 1)}`}
                    onClick={() => update({ details: draft.details.filter((_, i) => i !== index) })}
                  >
                    {t.remove}
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        )}
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => update({ details: [...draft.details, { label: "", value: "" }] })}
        >
          {t.addDetail}
        </Button>
      </Card>

      <Card as="section" aria-labelledby="vehicle-description" className="gap-5 p-5 md:p-6">
        <h3 id="vehicle-description" className="text-xl">
          {t.descriptionTitle}
        </h3>
        <RichTextEditor
          key={version}
          label={t.descriptionTitle}
          hint={t.descriptionHint}
          headings
          value={draft.description}
          onChange={(description) => update({ description })}
        />
      </Card>

      <Card as="section" aria-labelledby="vehicle-photos" className="gap-5 p-5 md:p-6">
        <div className="flex flex-col gap-1">
          <h3 id="vehicle-photos" className="text-xl">
            {t.photosTitle}
          </h3>
          <p className="text-sm text-muted">{t.photosHint}</p>
        </div>
        <PhotosField name={draft.name} photos={draft.images} onChange={(images) => update({ images })} />
      </Card>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-border bg-background px-4 py-3">
        <Button type="submit" loading={save.isPending} disabled={!dirty}>
          {content.admin.website.save}
        </Button>
        <Button variant="outline" disabled={!dirty || save.isPending} onClick={undo}>
          {content.admin.website.discard}
        </Button>
        {dirty && <p className="text-sm text-muted">{content.admin.website.unsaved}</p>}
        {vehicle && vehicle.status !== "inactive" && (
          <NewTabLink href={`/vehicles/${vehicle.slug}`} className="ml-auto text-sm">
            {content.admin.website.viewPage}
          </NewTabLink>
        )}
      </div>

      <ConfirmModal
        open={leaving}
        onOpenChange={setLeaving}
        title={t.leaveTitle}
        description={t.leaveDescription}
        confirmLabel={t.leave}
        cancelLabel={content.admin.common.cancel}
        onConfirm={onClose}
      />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------

/** Every tag as a checkbox shown as the tag itself, ticked when the car has it. */
function TagsField({ tagIds, onChange }: { tagIds: string[]; onChange: (tagIds: string[]) => void }) {
  const { data: tags, isError, refetch } = useVehicleTags();
  if (isError && !tags) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-danger">{t.tagsLoadError}</p>
        <Button size="sm" variant="outline" onClick={() => refetch()}>
          {content.states.retry}
        </Button>
      </div>
    );
  }
  if (!tags) return <p className="text-sm text-muted">{content.ui.loading}</p>;
  if (tags.length === 0) return <p className="text-sm text-muted">{t.tagsEmpty}</p>;

  const ticked = new Set(tagIds);
  const full = ticked.size >= MAX_TAGS_PER_VEHICLE;
  const known = tags.filter((tag) => ticked.has(tag.id)).length;
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="sr-only">{t.tagsTitle}</legend>
      <div className="flex flex-wrap gap-2">
        {tags.map((tag) => {
          const on = ticked.has(tag.id);
          return (
            <label
              key={tag.id}
              className={cn(
                "inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-sm font-medium",
                "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2",
                on ? TAG_COLOR_CLASS[tag.color] : "border-dashed border-border-strong bg-transparent text-muted",
                !on && full && "cursor-not-allowed opacity-50",
              )}
            >
              <input
                type="checkbox"
                checked={on}
                disabled={!on && full}
                onChange={() => onChange(on ? tagIds.filter((id) => id !== tag.id) : [...tagIds, tag.id])}
                className="size-4 accent-primary"
              />
              {tag.symbol && <span aria-hidden="true">{tag.symbol}</span>}
              {tag.label}
            </label>
          );
        })}
      </div>
      <p className="text-sm text-muted" aria-live="polite">
        {t.tagsSelected(known)}
      </p>
      {known > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-hidden="true">
          {tags
            .filter((tag) => ticked.has(tag.id))
            .map((tag) => (
              <VehicleTagChip key={tag.id} tag={tag} />
            ))}
        </div>
      )}
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

type UploadProblem = keyof typeof photoErrors;

/**
 * Uploads a picked photo: exactly as picked, or, over the bucket's 5 MB limit, scaled down to a JPEG first
 * (src/lib/image.ts). Throws an UploadProblem.
 */
async function uploadPhoto(file: File): Promise<VehiclePhoto> {
  if (!PHOTO_TYPES.includes(file.type)) throw "wrongType" satisfies UploadProblem;
  if (file.size > MAX_PHOTO_BYTES) throw "tooLarge" satisfies UploadProblem;
  let photo: Blob = file;
  let size: { width: number; height: number };
  try {
    if (file.size > MAX_VEHICLE_PHOTO_BYTES) photo = await (await fetch(await compressPhoto(file))).blob();
    const bitmap = await createImageBitmap(photo);
    size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
  } catch {
    throw "unreadable" satisfies UploadProblem;
  }
  try {
    return await uploadVehiclePhoto(photo, size, ratioOf(size.width, size.height));
  } catch {
    throw "upload" satisfies UploadProblem;
  }
}

/** The vehicle's photos in order, the card photo first: add, describe, reorder, make the card photo, remove. */
function PhotosField({ name, photos, onChange }: { name: string; photos: VehiclePhoto[]; onChange: (photos: VehiclePhoto[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (index: number, photo: VehiclePhoto) => onChange(photos.map((item, i) => (i === index ? photo : item)));

  async function pick(files: File[]) {
    if (input.current) input.current.value = "";
    if (files.length === 0) return;
    setProblem(null);
    setBusy(true);
    const uploaded: VehiclePhoto[] = [];
    for (const file of files) {
      try {
        const photo = await uploadPhoto(file);
        uploaded.push({ ...photo, label: name.trim() || photo.label });
      } catch (error) {
        setProblem(photoErrors[typeof error === "string" && error in photoErrors ? (error as UploadProblem) : "upload"]);
      }
    }
    setBusy(false);
    if (uploaded.length) onChange([...photos, ...uploaded]);
  }

  return (
    <>
      {photos.length === 0 ? (
        <p className="text-sm text-muted">{t.noPhotos}</p>
      ) : (
        <ol className="grid gap-4 sm:grid-cols-2">
          {photos.map((photo, index) => (
            <li key={`${photo.src}-${index}`} className="flex flex-col gap-3 rounded-md border border-border p-3">
              <div className="vehicle-stage relative aspect-video overflow-hidden rounded-sm border border-border">
                {photo.src && (
                  // eslint-disable-next-line @next/next/no-img-element -- the photo exactly as it is stored
                  <img src={photo.src} alt={photo.alt} className="size-full object-contain" />
                )}
                <span className="absolute top-2 left-2 rounded-sm bg-background px-2 py-0.5 text-xs font-semibold">
                  {index === 0 ? t.cardPhoto : t.photoNumber(index + 1)}
                </span>
              </div>
              <FormField label={t.alt} hint={t.altHint}>
                <Input value={photo.alt} autoComplete="off" onChange={(e) => set(index, { ...photo, alt: e.target.value })} />
              </FormField>
              <div className="flex flex-wrap gap-2">
                {index > 0 && (
                  <Button size="sm" variant="outline" onClick={() => onChange([photo, ...photos.filter((_, i) => i !== index)])}>
                    {t.makeCard}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t.moveLeftLabel(index + 1)}
                  disabled={index === 0}
                  onClick={() => onChange(move(photos, index, -1))}
                >
                  {t.moveLeft}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t.moveRightLabel(index + 1)}
                  disabled={index === photos.length - 1}
                  onClick={() => onChange(move(photos, index, 1))}
                >
                  {t.moveRight}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-danger"
                  aria-label={t.removePhotoLabel(index + 1)}
                  onClick={() => onChange(photos.filter((_, i) => i !== index))}
                >
                  {t.removePhoto}
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}
      <input
        ref={input}
        type="file"
        multiple
        accept={PHOTO_TYPES.join(",")}
        tabIndex={-1}
        aria-label={t.addPhotos}
        className="sr-only"
        onChange={(event) => pick(Array.from(event.target.files ?? []))}
      />
      <Button variant="outline" size="sm" className="self-start" loading={busy} onClick={() => input.current?.click()}>
        {busy ? t.uploading : t.addPhotos}
      </Button>
      {problem && (
        <p role="alert" className="text-sm font-medium text-danger">
          {problem}
        </p>
      )}
    </>
  );
}
