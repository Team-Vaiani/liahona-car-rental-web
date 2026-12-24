"use client";

import { useState, type FormEvent } from "react";
import { Alert, Button, Card, Checkbox, ChevronLeftIcon, ConfirmModal, FormField, Input, NewTabLink } from "@/components/ui";
import { content } from "@/content";
import { cleanTour, emptyTour, MAX_TOUR_PRICE, MAX_TOUR_STOPS, tourInputOf, type TourInput } from "@/lib/tours";
import type { Picture } from "@/lib/site-content";
import type { Tour, TourPhoto } from "@/types";
import { useTourMutations } from "../hooks/use-tours";
import { PhotoField } from "./photo-field";

const t = content.admin.website.tours.form;

type Errors = Record<string, string>;
type Stop = TourInput["stops"][number];

/** An empty price is fine ("Contact Us for Rates"); anything else must be whole pesos. */
function priceFrom(text: string): number | null | "invalid" {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const price = Number(trimmed);
  return /^\d{1,7}$/.test(trimmed) && price >= 1 && price <= MAX_TOUR_PRICE ? price : "invalid";
}

function validate(draft: TourInput, priceText: string): Errors {
  const errors: Errors = {};
  if (!draft.name.trim()) errors.name = content.admin.website.required;
  if (priceFrom(priceText) === "invalid") errors.price = t.priceInvalid;
  draft.stops.forEach((stop, index) => {
    // A row left completely empty is dropped on save; a photo needs its place's name.
    if (stop.photo && !stop.name.trim()) errors[`stop-${index}`] = content.admin.website.required;
  });
  return errors;
}

/** A newly picked photo is described by the tour's or place's name; the old photo's description would be wrong. */
const photoOf = (file: Picture): TourPhoto | null => (file ? { file, alt: "" } : null);

/**
 * One tour's form: everything its card on the Tours page shows, saved together with Save (and "Undo changes"),
 * like the other parts of the Website editor. A new tour starts hidden. Photos upload as soon as they are picked
 * and show on the website once the tour is saved.
 */
export function TourForm({ tour, onClose, onCreated }: { tour: Tour | null; onClose: () => void; onCreated: (tour: Tour) => void }) {
  const { save } = useTourMutations();
  const saved = tour ? tourInputOf(tour) : null;
  const start = saved ?? emptyTour();
  const priceOf = (input: TourInput) => (input.price === null ? "" : String(input.price));
  const [draft, setDraft] = useState<TourInput>(start);
  const [base, setBase] = useState<TourInput | null>(saved);
  const [priceText, setPriceText] = useState(priceOf(start));
  const [showErrors, setShowErrors] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // A save brings back the saved tour: start again from it.
  if (saved && JSON.stringify(saved) !== JSON.stringify(base)) {
    setBase(saved);
    setDraft(saved);
    setPriceText(priceOf(saved));
    setShowErrors(false);
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(start) || priceText !== priceOf(start);
  const errors = validate(draft, priceText);
  const shown = showErrors ? errors : {};
  const update = (change: Partial<TourInput>) => setDraft((current) => ({ ...current, ...change }));
  const updateStop = (index: number, change: Partial<Stop>) =>
    setDraft((current) => ({ ...current, stops: current.stops.map((stop, i) => (i === index ? { ...stop, ...change } : stop)) }));

  function moveStop(index: number, by: -1 | 1) {
    const stops = [...draft.stops];
    [stops[index], stops[index + by]] = [stops[index + by], stops[index]];
    update({ stops });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const price = priceFrom(priceText);
    if (Object.keys(errors).length > 0 || price === "invalid") {
      setShowErrors(true);
      return;
    }
    save.mutate(
      { id: tour?.id ?? null, input: cleanTour({ ...draft, price }), before: saved },
      { onSuccess: (result) => !tour && onCreated(result) },
    );
  }

  function undo() {
    setDraft(start);
    setPriceText(priceOf(start));
    setShowErrors(false);
  }

  return (
    <form noValidate onSubmit={submit} className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Button variant="ghost" size="sm" className="self-start" onClick={() => (dirty ? setLeaving(true) : onClose())}>
          <ChevronLeftIcon className="size-4" aria-hidden="true" />
          {t.back}
        </Button>
        <h2 className="text-2xl">{tour ? tour.name : t.newTitle}</h2>
      </div>

      {save.isError && <Alert variant="danger">{content.admin.common.saveError}</Alert>}

      <Card as="section" aria-labelledby="tour-basics" className="gap-5 p-5 md:p-6">
        <h3 id="tour-basics" className="text-xl">
          {t.basicsTitle}
        </h3>
        <FormField label={t.name} hint={t.nameHint} required error={shown.name}>
          <Input value={draft.name} maxLength={120} autoComplete="off" onChange={(e) => update({ name: e.target.value })} />
        </FormField>
        <FormField label={t.description} hint={t.descriptionHint}>
          <Input value={draft.description} maxLength={300} autoComplete="off" onChange={(e) => update({ description: e.target.value })} />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={t.price} hint={t.priceHint} error={shown.price}>
            <Input inputMode="numeric" value={priceText} autoComplete="off" onChange={(e) => setPriceText(e.target.value)} />
          </FormField>
          <FormField label={t.unit} hint={t.unitHint}>
            <Input value={draft.priceUnit} maxLength={40} autoComplete="off" onChange={(e) => update({ priceUnit: e.target.value })} />
          </FormField>
        </div>
        <Checkbox label={t.published} checked={draft.published} onChange={(e) => update({ published: e.target.checked })} />
      </Card>

      <Card as="section" aria-labelledby="tour-stops" className="gap-5 p-5 md:p-6">
        <div className="flex flex-col gap-1">
          <h3 id="tour-stops" className="text-xl">
            {t.stopsTitle}
          </h3>
          <p className="text-sm text-muted">{t.stopsHint}</p>
        </div>
        {draft.stops.length > 0 && (
          <ol className="flex flex-col gap-3">
            {draft.stops.map((stop, index) => (
              <li key={index} className="flex flex-col gap-3 rounded-md border border-border p-4">
                <h4 className="text-sm font-semibold">{t.stop(index + 1)}</h4>
                <FormField label={t.stopName} error={shown[`stop-${index}`]}>
                  <Input value={stop.name} maxLength={120} autoComplete="off" onChange={(e) => updateStop(index, { name: e.target.value })} />
                </FormField>
                <PhotoField
                  label={t.stopPhoto(index + 1)}
                  value={stop.photo?.file ?? null}
                  alt={stop.photo?.alt || stop.name}
                  folder="tours"
                  onChange={(file) => updateStop(index, { photo: photoOf(file) })}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={content.admin.website.tours.moveUp(stop.name || t.stop(index + 1))}
                    disabled={index === 0}
                    onClick={() => moveStop(index, -1)}
                  >
                    {content.admin.website.tours.up}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={content.admin.website.tours.moveDown(stop.name || t.stop(index + 1))}
                    disabled={index === draft.stops.length - 1}
                    onClick={() => moveStop(index, 1)}
                  >
                    {content.admin.website.tours.down}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger"
                    aria-label={`${t.remove}: ${stop.name || t.stop(index + 1)}`}
                    onClick={() => update({ stops: draft.stops.filter((_, i) => i !== index) })}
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
          disabled={draft.stops.length >= MAX_TOUR_STOPS}
          onClick={() => update({ stops: [...draft.stops, { name: "", photo: null }] })}
        >
          {t.addStop}
        </Button>
      </Card>

      <Card as="section" aria-labelledby="tour-photo" className="gap-5 p-5 md:p-6">
        <div className="flex flex-col gap-1">
          <h3 id="tour-photo" className="text-xl">
            {t.photoTitle}
          </h3>
          <p className="text-sm text-muted">{t.photoHint}</p>
        </div>
        <PhotoField
          label={t.photo}
          value={draft.photo?.file ?? null}
          alt={draft.photo?.alt || draft.name}
          folder="tours"
          onChange={(file) => update({ photo: photoOf(file) })}
        />
      </Card>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-border bg-background px-4 py-3">
        <Button type="submit" loading={save.isPending} disabled={!dirty}>
          {content.admin.website.save}
        </Button>
        <Button variant="outline" disabled={!dirty || save.isPending} onClick={undo}>
          {content.admin.website.discard}
        </Button>
        {dirty && <p className="text-sm text-muted">{content.admin.website.unsaved}</p>}
        {tour?.published && (
          <NewTabLink href="/tours" className="ml-auto text-sm">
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
