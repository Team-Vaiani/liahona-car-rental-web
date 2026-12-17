"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { MAX_TRIP_PHOTO_BYTES, tripPhotoSrc, uploadTripPhoto } from "@/api/trips";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  ChevronLeftIcon,
  ConfirmModal,
  FieldGroup,
  FormField,
  Input,
  NewTabLink,
  RadioGroup,
  Select,
  Textarea,
} from "@/components/ui";
import { content } from "@/content";
import { compressPhoto, MAX_PHOTO_BYTES } from "@/lib/image";
import { cleanTrip, emptyTrip, SLUG_PATTERN, slugify, TOUR_KINDS, tripInputSchema, type Trip, type TripInput, type TripPhoto } from "@/lib/trips";
import { useTripMutations } from "../hooks/use-trips";
import { RichTextEditor } from "./rich-text-editor";

const t = content.admin.website.trips.form;
/** The formats the photo picker offers (the site-images bucket takes these). */
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Field errors by name; empty when the trip can be saved. */
type Errors = Record<string, string>;
type Update = (change: Partial<TripInput>) => void;

/** The editable part of a saved trip. */
function inputOf(trip: Trip): TripInput {
  // In the schema's key order, so comparing it with the working copy is reliable.
  return Object.fromEntries(Object.keys(tripInputSchema.shape).map((key) => [key, trip[key as keyof TripInput]])) as TripInput;
}

function validate(draft: TripInput, priceText: string): Errors {
  const errors: Errors = {};
  if (!draft.name.trim()) errors.name = content.admin.website.required;
  if (!SLUG_PATTERN.test(draft.slug)) errors.slug = draft.slug ? t.slugInvalid : content.admin.website.required;
  if (!/^\d{1,8}$/.test(priceText.trim())) errors.price = t.priceInvalid;
  draft.highlights.forEach((item, i) => {
    if (!item.title.trim() && item.body.trim()) errors[`highlights.${i}.title`] = content.admin.website.required;
  });
  draft.itinerary.forEach((stop, i) => {
    if (!stop.title.trim() && (stop.time.trim() || stop.detail.trim())) errors[`itinerary.${i}.title`] = content.admin.website.required;
  });
  draft.sections.forEach((section, s) =>
    section.list.forEach((item, i) => {
      if (!item.title.trim() && item.body.trim()) errors[`sections.${s}.list.${i}.title`] = content.admin.website.required;
    }),
  );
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
 * One trip's form: everything its page on the website shows, saved together with Save (and "Undo changes"),
 * like the other parts of the Website editor. A new trip gets its web address from its name until staff
 * change it. Photos upload as soon as they are picked and show on the website once the trip is saved.
 */
export function TripForm({ trip, onClose, onCreated }: { trip: Trip | null; onClose: () => void; onCreated: (trip: Trip) => void }) {
  const { save } = useTripMutations();
  const saved = trip ? inputOf(trip) : null;
  const start = saved ?? emptyTrip("transfers");
  const [draft, setDraft] = useState<TripInput>(start);
  const [base, setBase] = useState<TripInput | null>(saved);
  const [priceText, setPriceText] = useState(saved ? String(saved.price) : "");
  const [slugEdited, setSlugEdited] = useState(Boolean(trip));
  // Bumped to rebuild the text boxes (they keep their own copy while typing) after Undo or a save.
  const [version, setVersion] = useState(0);
  const [showErrors, setShowErrors] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // A save brings back the saved trip: start again from it.
  if (saved && JSON.stringify(saved) !== JSON.stringify(base)) {
    setBase(saved);
    setDraft(saved);
    setPriceText(String(saved.price));
    setVersion((n) => n + 1);
    setShowErrors(false);
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved ?? emptyTrip("transfers")) || (!saved && priceText !== "");
  const errors = validate(draft, priceText);
  const shown = showErrors ? errors : {};
  const update: Update = (change) => setDraft((current) => ({ ...current, ...change }));

  function submit(event: FormEvent) {
    event.preventDefault();
    if (Object.keys(errors).length > 0) {
      setShowErrors(true);
      return;
    }
    const input = cleanTrip({ ...draft, price: Number(priceText.trim()) });
    save.mutate(
      { id: trip?.id ?? null, input, before: saved },
      { onSuccess: (result) => !trip && onCreated(result) },
    );
  }

  function undo() {
    setDraft(start);
    setPriceText(saved ? String(saved.price) : "");
    setSlugEdited(Boolean(trip));
    setVersion((n) => n + 1);
    setShowErrors(false);
  }

  return (
    <form noValidate onSubmit={submit} className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Button variant="ghost" size="sm" className="self-start" onClick={() => (dirty ? setLeaving(true) : onClose())}>
          <ChevronLeftIcon className="size-4" aria-hidden="true" />
          {t.back}
        </Button>
        <h2 className="text-2xl">{trip ? trip.name : t.newTitle}</h2>
      </div>

      {save.isError && <Alert variant="danger">{content.admin.common.saveError}</Alert>}

      <div key={version} className="flex flex-col gap-6">
        <Card as="section" aria-labelledby="trip-basics" className="gap-5 p-5 md:p-6">
          <h3 id="trip-basics" className="text-xl">
            {t.basicsTitle}
          </h3>
          <FormField label={t.name} hint={t.nameHint} required error={shown.name}>
            <Input
              value={draft.name}
              autoComplete="off"
              onChange={(e) => update({ name: e.target.value, ...(slugEdited ? {} : { slug: slugify(e.target.value) }) })}
            />
          </FormField>
          <FieldGroup label={t.kind}>
            <RadioGroup
              name="trip-kind"
              value={draft.kind}
              onValueChange={(kind) => update({ kind: kind as TripInput["kind"] })}
              options={TOUR_KINDS.map((kind) => ({ value: kind, label: t.kinds[kind] }))}
            />
          </FieldGroup>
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
            <FormField label={t.price} hint={t.priceHint} required error={shown.price}>
              <Input
                inputMode="numeric"
                autoComplete="off"
                value={priceText}
                onChange={(e) => {
                  setPriceText(e.target.value);
                  if (/^\d{1,8}$/.test(e.target.value.trim())) update({ price: Number(e.target.value.trim()) });
                }}
              />
            </FormField>
            <FormField label={t.unit} hint={t.unitHint}>
              <Input value={draft.unit} autoComplete="off" onChange={(e) => update({ unit: e.target.value })} />
            </FormField>
          </div>
          <FormField label={t.capacity} hint={t.capacityHint}>
            <Input value={draft.capacity} autoComplete="off" onChange={(e) => update({ capacity: e.target.value })} />
          </FormField>
          <RowsField
            legend={t.factsTitle}
            hint={t.factsHint}
            items={draft.facts}
            onChange={(facts) => update({ facts })}
            fields={[
              { key: "label", label: t.factLabel },
              { key: "value", label: t.factValue },
            ]}
            inline
            itemLabel={t.fact}
            addLabel={t.addFact}
            empty={{ label: "", value: "" }}
          />
          <Checkbox label={t.published} checked={draft.published} onChange={(e) => update({ published: e.target.checked })} />
        </Card>

        <Card as="section" aria-labelledby="trip-photos" className="gap-5 p-5 md:p-6">
          <div className="flex flex-col gap-1">
            <h3 id="trip-photos" className="text-xl">
              {t.photosTitle}
            </h3>
            <p className="text-sm text-muted">{t.photosHint}</p>
          </div>
          <PhotosField photos={draft.photos} onChange={(photos) => update({ photos })} />
        </Card>

        <Card as="section" aria-labelledby="trip-intro" className="gap-5 p-5 md:p-6">
          <h3 id="trip-intro" className="text-xl">
            {t.introTitle}
          </h3>
          <FormField label={t.tagline} hint={t.taglineHint}>
            <Input value={draft.tagline} autoComplete="off" onChange={(e) => update({ tagline: e.target.value })} />
          </FormField>
          <FormField label={t.intro} hint={t.introHint}>
            <Textarea rows={3} value={draft.intro} onChange={(e) => update({ intro: e.target.value })} />
          </FormField>
        </Card>

        <Card as="section" aria-labelledby="trip-description" className="gap-5 p-5 md:p-6">
          <h3 id="trip-description" className="text-xl">
            {t.descriptionTitle}
          </h3>
          <RichTextEditor
            label={t.description}
            hint={t.descriptionHint}
            headings
            value={draft.description}
            onChange={(description) => update({ description })}
          />
        </Card>

        <Card as="section" aria-labelledby="trip-sections" className="gap-5 p-5 md:p-6">
          <div className="flex flex-col gap-1">
            <h3 id="trip-sections" className="text-xl">
              {t.sectionsTitle}
            </h3>
            <p className="text-sm text-muted">{t.sectionsHint}</p>
          </div>
          <SectionsField draft={draft} update={update} errors={shown} />
        </Card>

        <Card as="section" aria-labelledby="trip-map" className="gap-5 p-5 md:p-6">
          <div className="flex flex-col gap-1">
            <h3 id="trip-map" className="text-xl">
              {t.mapTitle}
            </h3>
            <p className="text-sm text-muted">{t.mapHint}</p>
          </div>
          <MapField draft={draft} update={update} />
        </Card>

        <Card as="section" aria-labelledby="trip-highlights" className="gap-5 p-5 md:p-6">
          <div className="flex flex-col gap-1">
            <h3 id="trip-highlights" className="text-xl">
              {t.highlightsTitle}
            </h3>
            <p className="text-sm text-muted">{t.highlightsHint}</p>
          </div>
          <RowsField
            items={draft.highlights}
            onChange={(highlights) => update({ highlights })}
            fields={[
              { key: "title", label: t.pointTitle },
              { key: "body", label: t.pointBody, multiline: true },
            ]}
            itemLabel={t.highlight}
            addLabel={t.addHighlight}
            empty={{ title: "", body: "" }}
            errors={shown}
            errorPrefix="highlights"
          />
        </Card>

        <Card as="section" aria-labelledby="trip-itinerary" className="gap-5 p-5 md:p-6">
          <div className="flex flex-col gap-1">
            <h3 id="trip-itinerary" className="text-xl">
              {t.itineraryTitle}
            </h3>
            <p className="text-sm text-muted">{t.itineraryHint}</p>
          </div>
          <RowsField
            items={draft.itinerary}
            onChange={(itinerary) => update({ itinerary })}
            fields={[
              { key: "time", label: t.stopTime },
              { key: "title", label: t.stopTitle },
              { key: "detail", label: t.stopDetail, multiline: true },
            ]}
            itemLabel={t.stop}
            addLabel={t.addStop}
            empty={{ time: "", title: "", detail: "" }}
            errors={shown}
            errorPrefix="itinerary"
          />
        </Card>

        <Card as="section" aria-labelledby="trip-inclusions" className="gap-5 p-5 md:p-6">
          <h3 id="trip-inclusions" className="text-xl">
            {t.inclusionsTitle}
          </h3>
          <LinesField label={t.inclusionsTitle} hideLabel hint={t.inclusionsHint} value={draft.inclusions} onChange={(inclusions) => update({ inclusions })} />
        </Card>

        <Card as="section" aria-labelledby="trip-closing" className="gap-5 p-5 md:p-6">
          <div className="flex flex-col gap-1">
            <h3 id="trip-closing" className="text-xl">
              {t.closingTitle}
            </h3>
            <p className="text-sm text-muted">{t.closingHint}</p>
          </div>
          <FormField label={t.closingHeading}>
            <Input
              value={draft.closing?.title ?? ""}
              autoComplete="off"
              onChange={(e) => update({ closing: { title: e.target.value, body: draft.closing?.body ?? [] } })}
            />
          </FormField>
          <LinesField
            label={t.closingBody}
            hint={t.paragraphsHint}
            paragraphs
            value={draft.closing?.body ?? []}
            onChange={(body) => update({ closing: { title: draft.closing?.title ?? "", body } })}
          />
        </Card>
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-border bg-background px-4 py-3">
        <Button type="submit" loading={save.isPending} disabled={!dirty}>
          {content.admin.website.save}
        </Button>
        <Button variant="outline" disabled={!dirty || save.isPending} onClick={undo}>
          {content.admin.website.discard}
        </Button>
        {dirty && <p className="text-sm text-muted">{content.admin.website.unsaved}</p>}
        {trip && (
          <NewTabLink href={`/special-offers/${trip.slug}`} className="ml-auto text-sm">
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
// Texts and lists
// ---------------------------------------------------------------------------

/**
 * Several paragraphs (an empty line between them) or lines in one text box. It keeps its own copy while
 * typing, so an empty line being typed is not lost; the form gets the paragraphs or lines without blanks.
 */
function LinesField({
  label,
  hint,
  hideLabel,
  paragraphs,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  hideLabel?: boolean;
  /** Paragraphs split at empty lines; otherwise one item per line. */
  paragraphs?: boolean;
  value: string[];
  onChange: (value: string[]) => void;
}) {
  const separator = paragraphs ? "\n\n" : "\n";
  const [text, setText] = useState(value.join(separator));
  return (
    <FormField label={label} hint={hint} hideLabel={hideLabel}>
      <Textarea
        rows={paragraphs ? 5 : 4}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange(e.target.value.split(paragraphs ? /\n\s*\n/ : "\n").map((item) => item.trim()).filter(Boolean));
        }}
      />
    </FormField>
  );
}

/** Up, down and remove, for one item of a list. */
function ItemActions({
  index,
  count,
  upLabel,
  downLabel,
  removeLabel,
  onMove,
  onRemove,
}: {
  index: number;
  count: number;
  upLabel: string;
  downLabel: string;
  removeLabel: string;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="ghost" aria-label={upLabel} disabled={index === 0} onClick={() => onMove(-1)}>
        {t.moveUp}
      </Button>
      <Button size="sm" variant="ghost" aria-label={downLabel} disabled={index === count - 1} onClick={() => onMove(1)}>
        {t.moveDown}
      </Button>
      <Button size="sm" variant="ghost" className="text-danger" aria-label={removeLabel} onClick={onRemove}>
        {t.remove}
      </Button>
    </div>
  );
}

/** A list of small records (price card rows, reasons to book, stops, numbered points), each a few text fields. */
function RowsField<T extends Record<string, string>>({
  legend,
  hint,
  items,
  onChange,
  fields,
  inline,
  itemLabel,
  addLabel,
  empty,
  errors = {},
  errorPrefix = "",
}: {
  legend?: string;
  hint?: string;
  items: T[];
  onChange: (items: T[]) => void;
  fields: { key: keyof T & string; label: string; multiline?: boolean }[];
  /** The fields side by side on wide screens. */
  inline?: boolean;
  itemLabel: (n: number) => string;
  addLabel: string;
  empty: T;
  errors?: Errors;
  errorPrefix?: string;
}) {
  const set = (index: number, change: Partial<T>) => onChange(items.map((item, i) => (i === index ? { ...item, ...change } : item)));
  const body = (
    <>
      {items.length > 0 && (
        <ol className="flex flex-col gap-3">
          {items.map((item, index) => (
            <li key={index} className="flex flex-col gap-3 rounded-md border border-border p-4">
              <h4 className="text-sm font-semibold">{itemLabel(index + 1)}</h4>
              <div className={inline ? "grid gap-3 sm:grid-cols-2" : "flex flex-col gap-3"}>
                {fields.map((field) => (
                  <FormField key={field.key} label={field.label} error={errors[`${errorPrefix}.${index}.${field.key}`]}>
                    {field.multiline ? (
                      <Textarea rows={2} value={item[field.key]} onChange={(e) => set(index, { [field.key]: e.target.value } as Partial<T>)} />
                    ) : (
                      <Input
                        value={item[field.key]}
                        autoComplete="off"
                        onChange={(e) => set(index, { [field.key]: e.target.value } as Partial<T>)}
                      />
                    )}
                  </FormField>
                ))}
              </div>
              <ItemActions
                index={index}
                count={items.length}
                upLabel={`${t.moveUp}: ${itemLabel(index + 1)}`}
                downLabel={`${t.moveDown}: ${itemLabel(index + 1)}`}
                removeLabel={`${t.remove}: ${itemLabel(index + 1)}`}
                onMove={(by) => onChange(move(items, index, by))}
                onRemove={() => onChange(items.filter((_, i) => i !== index))}
              />
            </li>
          ))}
        </ol>
      )}
      <Button variant="outline" size="sm" className="self-start" onClick={() => onChange([...items, { ...empty }])}>
        {addLabel}
      </Button>
    </>
  );
  if (!legend) return <div className="flex flex-col gap-3">{body}</div>;
  return (
    <FieldGroup label={legend} hint={hint}>
      <div className="flex flex-col gap-3">{body}</div>
    </FieldGroup>
  );
}

/** The write-up sections: each a heading, paragraphs, numbered points, bullet points and paragraphs after them. */
function SectionsField({ draft, update, errors }: { draft: TripInput; update: Update; errors: Errors }) {
  const sections = draft.sections;
  const set = (index: number, change: Partial<TripInput["sections"][number]>) =>
    update({ sections: sections.map((section, i) => (i === index ? { ...section, ...change } : section)) });

  /** Keeps the route map with its section when sections move or go. */
  function reorder(next: TripInput["sections"], mapSection: number | null) {
    update({
      sections: next,
      map: draft.map && mapSection !== null ? { ...draft.map, section: mapSection } : draft.map && next.length > 0 ? { ...draft.map, section: 0 } : null,
    });
  }

  return (
    <>
      {sections.length > 0 && (
        <ol className="flex flex-col gap-4">
          {sections.map((section, index) => (
            <li key={index} className="flex flex-col gap-4 rounded-md border border-border p-4">
              <h4 className="text-base font-semibold">{t.section(index + 1)}</h4>
              <FormField label={t.sectionHeading}>
                <Input value={section.title} autoComplete="off" onChange={(e) => set(index, { title: e.target.value })} />
              </FormField>
              <LinesField label={t.sectionBody} hint={t.paragraphsHint} paragraphs value={section.body} onChange={(body) => set(index, { body })} />
              <RowsField
                legend={t.sectionList}
                items={section.list}
                onChange={(list) => set(index, { list })}
                fields={[
                  { key: "title", label: t.pointTitle },
                  { key: "body", label: t.pointBody, multiline: true },
                ]}
                itemLabel={t.point}
                addLabel={t.addPoint}
                empty={{ title: "", body: "" }}
                errors={errors}
                errorPrefix={`sections.${index}.list`}
              />
              <LinesField label={t.sectionBullets} hint={t.linesHint} value={section.bullets} onChange={(bullets) => set(index, { bullets })} />
              <LinesField label={t.sectionAfter} hint={t.paragraphsHint} paragraphs value={section.after} onChange={(after) => set(index, { after })} />
              <ItemActions
                index={index}
                count={sections.length}
                upLabel={t.moveSectionUp(index + 1)}
                downLabel={t.moveSectionDown(index + 1)}
                removeLabel={t.removeSection(index + 1)}
                onMove={(by) => {
                  const at = draft.map?.section;
                  reorder(move(sections, index, by), at === index ? index + by : at === index + by ? index : (at ?? null));
                }}
                onRemove={() => {
                  const at = draft.map?.section ?? null;
                  reorder(
                    sections.filter((_, i) => i !== index),
                    at === null || at === index ? null : at > index ? at - 1 : at,
                  );
                }}
              />
            </li>
          ))}
        </ol>
      )}
      <Button
        variant="outline"
        className="self-start"
        onClick={() => update({ sections: [...sections, { title: "", body: [], list: [], bullets: [], after: [] }] })}
      >
        {t.addSection}
      </Button>
    </>
  );
}

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

type UploadProblem = keyof typeof t.photoErrors;

/** The pixel size of a picked photo. */
async function sizeOf(photo: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(photo);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

/**
 * Uploads a picked photo: exactly as picked, or, over the bucket's 5 MB limit, scaled down to a JPEG first
 * (src/lib/image.ts). Throws an UploadProblem.
 */
async function uploadPhoto(file: File): Promise<TripPhoto> {
  if (!PHOTO_TYPES.includes(file.type)) throw "wrongType" satisfies UploadProblem;
  if (file.size > MAX_PHOTO_BYTES) throw "tooLarge" satisfies UploadProblem;
  let photo: Blob = file;
  try {
    if (file.size > MAX_TRIP_PHOTO_BYTES) photo = await (await fetch(await compressPhoto(file))).blob();
  } catch {
    throw "unreadable" satisfies UploadProblem;
  }
  let size;
  try {
    size = await sizeOf(photo);
  } catch {
    throw "unreadable" satisfies UploadProblem;
  }
  try {
    return await uploadTripPhoto(photo, size);
  } catch {
    throw "upload" satisfies UploadProblem;
  }
}

/** A hidden file input and the button that opens it; each picked photo is uploaded and handed over. */
function UploadButton({
  label,
  multiple,
  onUploaded,
  onProblem,
}: {
  label: string;
  multiple?: boolean;
  onUploaded: (photos: TripPhoto[]) => void;
  onProblem: (problem: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [busy, setBusy] = useState(false);

  async function pick(files: File[]) {
    if (input.current) input.current.value = "";
    if (files.length === 0) return;
    onProblem(null);
    setBusy(true);
    const uploaded: TripPhoto[] = [];
    for (const file of files) {
      try {
        uploaded.push(await uploadPhoto(file));
      } catch (problem) {
        onProblem(t.photoErrors[typeof problem === "string" && problem in t.photoErrors ? (problem as UploadProblem) : "upload"]);
      }
    }
    setBusy(false);
    if (uploaded.length) onUploaded(uploaded);
  }

  return (
    <>
      <input
        ref={input}
        id={id}
        type="file"
        multiple={multiple}
        accept={PHOTO_TYPES.join(",")}
        tabIndex={-1}
        aria-label={label}
        className="sr-only"
        onChange={(event) => pick(Array.from(event.target.files ?? []))}
      />
      <Button variant="outline" size="sm" className="self-start" loading={busy} onClick={() => input.current?.click()}>
        {busy ? t.uploading : label}
      </Button>
    </>
  );
}

/** A photo's description and which part short tiles keep in view. */
function PhotoDetails({ photo, onChange, focus = true }: { photo: TripPhoto; onChange: (photo: TripPhoto) => void; focus?: boolean }) {
  const presets = Object.keys(t.focusOptions);
  return (
    <>
      <FormField label={t.alt} hint={t.altHint}>
        <Input value={photo.alt} autoComplete="off" onChange={(e) => onChange({ ...photo, alt: e.target.value })} />
      </FormField>
      {focus && (
        <FormField label={t.focus}>
          <Select value={photo.focus} onChange={(e) => onChange({ ...photo, focus: e.target.value })}>
            {Object.entries(t.focusOptions).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
            {!presets.includes(photo.focus) && <option value={photo.focus}>{t.focusCustom(photo.focus)}</option>}
          </Select>
        </FormField>
      )}
    </>
  );
}

/** The trip's photos in order, the card photo first: add, describe, reorder, make the card photo, remove. */
function PhotosField({ photos, onChange }: { photos: TripPhoto[]; onChange: (photos: TripPhoto[]) => void }) {
  const [problem, setProblem] = useState<string | null>(null);
  const set = (index: number, photo: TripPhoto) => onChange(photos.map((item, i) => (i === index ? photo : item)));

  return (
    <>
      {photos.length === 0 ? (
        <p className="text-sm text-muted">{t.noPhotos}</p>
      ) : (
        <ol className="grid gap-4 sm:grid-cols-2">
          {photos.map((photo, index) => (
            <li key={`${tripPhotoSrc(photo)}-${index}`} className="flex flex-col gap-3 rounded-md border border-border p-3">
              <div className="relative aspect-video overflow-hidden rounded-sm border border-border bg-surface-muted">
                {/* eslint-disable-next-line @next/next/no-img-element -- the photo exactly as it is stored */}
                <img
                  src={tripPhotoSrc(photo)}
                  alt={photo.alt}
                  className="size-full object-cover"
                  style={{ objectPosition: photo.focus || undefined }}
                />
                <span className="absolute top-2 left-2 rounded-sm bg-background px-2 py-0.5 text-xs font-semibold">
                  {index === 0 ? t.cardPhoto : t.photoNumber(index + 1)}
                </span>
              </div>
              <PhotoDetails photo={photo} onChange={(next) => set(index, next)} />
              <div className="flex flex-wrap gap-2">
                {index > 0 && (
                  <Button size="sm" variant="outline" onClick={() => onChange([photo, ...photos.filter((_, i) => i !== index)])}>
                    {t.makeCard}
                  </Button>
                )}
                <Button size="sm" variant="ghost" aria-label={t.moveLeftLabel(index + 1)} disabled={index === 0} onClick={() => onChange(move(photos, index, -1))}>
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
      <UploadButton label={t.addPhotos} multiple onUploaded={(added) => onChange([...photos, ...added])} onProblem={setProblem} />
      {problem && (
        <p role="alert" className="text-sm font-medium text-danger">
          {problem}
        </p>
      )}
    </>
  );
}

/** The route map: upload, replace or remove it, describe it, and pick the section it ends. */
function MapField({ draft, update }: { draft: TripInput; update: Update }): ReactNode {
  const [problem, setProblem] = useState<string | null>(null);
  const map = draft.map;

  return (
    <>
      {map ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <div className="w-full shrink-0 overflow-hidden rounded-sm border border-border bg-surface-muted sm:w-48">
            {/* eslint-disable-next-line @next/next/no-img-element -- the map exactly as it is stored */}
            <img src={tripPhotoSrc(map.photo)} alt={map.photo.alt} className="block h-auto w-full" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <PhotoDetails photo={map.photo} focus={false} onChange={(photo) => update({ map: { ...map, photo } })} />
            {draft.sections.length > 0 ? (
              <FormField label={t.mapSection}>
                <Select value={String(Math.min(map.section, draft.sections.length - 1))} onChange={(e) => update({ map: { ...map, section: Number(e.target.value) } })}>
                  {draft.sections.map((section, index) => (
                    <option key={index} value={index}>
                      {t.sectionOption(index + 1, section.title.trim())}
                    </option>
                  ))}
                </Select>
              </FormField>
            ) : (
              <Alert variant="warning" title={t.mapNeedsSection} />
            )}
            <div className="flex flex-wrap gap-2">
              <UploadButton
                label={t.mapReplace}
                onUploaded={([photo]) => update({ map: { ...map, photo: { ...photo, alt: map.photo.alt } } })}
                onProblem={setProblem}
              />
              <Button size="sm" variant="ghost" className="text-danger" onClick={() => update({ map: null })}>
                {t.mapRemove}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted">{t.mapNone}</p>
          {draft.sections.length === 0 && <Alert variant="warning" title={t.mapNeedsSection} />}
          <UploadButton label={t.mapUpload} onUploaded={([photo]) => update({ map: { photo, section: 0 } })} onProblem={setProblem} />
        </>
      )}
      {problem && (
        <p role="alert" className="text-sm font-medium text-danger">
          {problem}
        </p>
      )}
    </>
  );
}
