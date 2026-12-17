"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import {
  Alert,
  Button,
  Card,
  ErrorState,
  FieldGroup,
  FormField,
  Input,
  NewTabLink,
  RadioGroup,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import { content } from "@/content";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { PlaceInput } from "@/features/shared/place-input";
import { pointFromText, pointToText } from "@/lib/delivery";
import { BUILT_IN_SHARE_LOGO, logoFileUrl } from "@/api/brand";
import { BUILT_IN_LOGO } from "@/lib/brand";
import { MAPS_API_KEY } from "@/lib/maps";
import type { AboutContent, ContactContent, GeneralContent, LegalContent, SiteContent, SiteContentKey } from "@/lib/site-content";
import { useSaveSiteContent, useSiteContent } from "../hooks/use-site-content";
import { DeliveryFeesEditor } from "./delivery-fees-editor";
import { FeaturedVehiclesEditor } from "./featured-vehicles-editor";
import { LogoField } from "./logo-field";
import { PhotoField } from "./photo-field";
import { RentalPhotosEditor } from "./rental-photos-editor";
import { RichTextEditor } from "./rich-text-editor";
import { TripsEditor } from "./trips-editor";
import { VlogsEditor } from "./vlogs-editor";
import { VehiclesEditor } from "./vehicles-editor";

const t = content.admin.website;

/** Where each part shows on the website, for "View this page". */
const PAGE_OF: Record<SiteContentKey, string> = {
  general: "/",
  about: "/about",
  contact: "/contact",
  privacy: "/privacy",
  terms: "/terms",
};

/** Field errors by name; empty when the part can be saved. */
type Errors = Record<string, string>;

/**
 * Admin → Website editor: the public website's logos, texts and pictures, in five tabs, each saved on its own
 * (unsaved changes stay while switching tabs), plus the home page's renter photos, the vehicles, the home page's featured vehicles, the
 * Tours & Transfers trips and the delivery fees, which each change on their own. Each person sees only the
 * tabs their role's permissions include.
 */
export function WebsiteEditor() {
  const query = useSiteContent();
  const { can } = useAuth();
  // One permission per tab; the five page tabs share "Edit website pages".
  const pages = can("edit_website_pages");
  const rentals = can("manage_renter_photos");
  const vehicles = can("manage_vehicles");
  const featured = can("manage_featured_vehicles");
  const trips = can("manage_trips");
  const vlogsTab = can("manage_vlogs");
  const delivery = can("manage_delivery_fees");
  const firstTab = pages
    ? "general"
    : rentals
      ? "rentals"
      : vehicles
        ? "vehicles"
        : featured
          ? "featured"
          : trips
            ? "trips"
            : vlogsTab
              ? "vlogs"
              : "delivery";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1>{t.title}</h1>
        <p className="max-w-narrow text-lg text-muted">{t.description}</p>
      </div>

      {query.isError ? (
        <ErrorState onRetry={() => query.refetch()} />
      ) : query.isPending ? (
        <div className="flex flex-col gap-3" aria-hidden="true">
          <Skeleton className="h-12" />
          <Skeleton className="h-64" />
        </div>
      ) : (
        <Tabs defaultValue={firstTab}>
          <TabsList className="overflow-x-auto">
            {pages &&
              (Object.keys(t.tabs) as SiteContentKey[]).map((key) => (
                <TabsTrigger key={key} value={key}>
                  {t.tabs[key]}
                </TabsTrigger>
              ))}
            {rentals && <TabsTrigger value="rentals">{t.rentalsTab}</TabsTrigger>}
            {vehicles && <TabsTrigger value="vehicles">{t.vehiclesTab}</TabsTrigger>}
            {featured && <TabsTrigger value="featured">{t.featuredTab}</TabsTrigger>}
            {trips && <TabsTrigger value="trips">{t.tripsTab}</TabsTrigger>}
            {vlogsTab && <TabsTrigger value="vlogs">{t.vlogsTab}</TabsTrigger>}
            {delivery && <TabsTrigger value="delivery">{t.deliveryTab}</TabsTrigger>}
          </TabsList>
          {/* Kept mounted, so a tab's unsaved changes survive switching to another one. */}
          {pages && (
            <>
              <TabsContent value="general" forceMount className="data-[state=inactive]:hidden">
                <PartEditor part="general" saved={query.data.general} validate={validateGeneral}>
                  {(draft, update, errors) => <GeneralFields draft={draft} update={update} errors={errors} />}
                </PartEditor>
              </TabsContent>
              <TabsContent value="about" forceMount className="data-[state=inactive]:hidden">
                <PartEditor part="about" saved={query.data.about} validate={validateAbout}>
                  {(draft, update, errors) => <AboutFields draft={draft} update={update} errors={errors} />}
                </PartEditor>
              </TabsContent>
              <TabsContent value="contact" forceMount className="data-[state=inactive]:hidden">
                <PartEditor part="contact" saved={query.data.contact} validate={validateContact}>
                  {(draft, update, errors) => <ContactFields draft={draft} update={update} errors={errors} />}
                </PartEditor>
              </TabsContent>
              {(["privacy", "terms"] as const).map((part) => (
                <TabsContent key={part} value={part} forceMount className="data-[state=inactive]:hidden">
                  <PartEditor part={part} saved={query.data[part]} validate={validateLegal}>
                    {(draft, update, errors) => (
                      <LegalFields draft={draft} update={update} errors={errors} placeholder={!query.data.edited[part]} />
                    )}
                  </PartEditor>
                </TabsContent>
              ))}
            </>
          )}
          {/* Not a saved part: each photo is added, shown or hidden, and deleted on its own. */}
          {rentals && (
            <TabsContent value="rentals">
              <RentalPhotosEditor />
            </TabsContent>
          )}
          {/* Not a saved part: each vehicle is saved, moved and deleted on its own. */}
          {vehicles && (
            <TabsContent value="vehicles">
              <VehiclesEditor />
            </TabsContent>
          )}
          {/* Not a saved part: the home page's picks are saved together, on their own. */}
          {featured && (
            <TabsContent value="featured">
              <FeaturedVehiclesEditor />
            </TabsContent>
          )}
          {/* Not a saved part: each trip is saved, shown or hidden, moved and deleted on its own. */}
          {trips && (
            <TabsContent value="trips">
              <TripsEditor />
            </TabsContent>
          )}
          {/* Not a saved part: each vlog is uploaded, saved, shown or hidden and deleted on its own. */}
          {vlogsTab && (
            <TabsContent value="vlogs">
              <VlogsEditor />
            </TabsContent>
          )}
          {/* Not a saved part: each area's fees are changed on their own. */}
          {delivery && (
            <TabsContent value="delivery">
              <DeliveryFeesEditor />
            </TabsContent>
          )}
        </Tabs>
      )}
    </div>
  );
}

/** Changes some fields of the working copy (or works them out from the latest copy). */
type Update<T> = (change: Partial<T> | ((current: T) => Partial<T>)) => void;

/**
 * One part's form: a working copy of the saved text, Save and "Undo changes". After saving, the form
 * starts again from what was saved.
 */
function PartEditor<K extends SiteContentKey>({
  part,
  saved,
  validate,
  children,
}: {
  part: K;
  saved: SiteContent[K];
  validate: (draft: SiteContent[K]) => Errors;
  children: (draft: SiteContent[K], update: Update<SiteContent[K]>, errors: Errors) => ReactNode;
}) {
  const save = useSaveSiteContent();
  const [draft, setDraft] = useState(saved);
  const [base, setBase] = useState(saved);
  // Bumped to rebuild the fields (the formatted-text editors keep their own copy) after Undo or a save.
  const [version, setVersion] = useState(0);
  const [showErrors, setShowErrors] = useState(false);

  // A save brings back the saved text: start again from it. (Other tabs' parts come back unchanged and
  // keep their unsaved changes.)
  if (JSON.stringify(saved) !== JSON.stringify(base)) {
    setBase(saved);
    setDraft(saved);
    setVersion((n) => n + 1);
    setShowErrors(false);
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const errors = validate(draft);
  const update: Update<SiteContent[K]> = (change) =>
    setDraft((current) => ({ ...current, ...(typeof change === "function" ? change(current) : change) }));

  function submit(event: FormEvent) {
    event.preventDefault();
    if (Object.keys(errors).length > 0) {
      setShowErrors(true);
      return;
    }
    save.mutate({ key: part, value: draft, before: saved } as Parameters<typeof save.mutate>[0]);
  }

  return (
    <form noValidate onSubmit={submit} className="flex max-w-3xl flex-col gap-6">
      <div key={version} className="flex flex-col gap-6">
        {children(draft, update, showErrors ? errors : {})}
      </div>
      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-border bg-background px-4 py-3">
        <Button type="submit" loading={save.isPending} disabled={!dirty}>
          {t.save}
        </Button>
        <Button
          variant="outline"
          disabled={!dirty || save.isPending}
          onClick={() => {
            setDraft(saved);
            setVersion((n) => n + 1);
            setShowErrors(false);
          }}
        >
          {t.discard}
        </Button>
        {dirty && <p className="text-sm text-muted">{t.unsaved}</p>}
        <NewTabLink href={PAGE_OF[part]} className="ml-auto text-sm">
          {t.viewPage}
        </NewTabLink>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Branding: the logos, and what is on every page
// ---------------------------------------------------------------------------

function validateGeneral(draft: GeneralContent): Errors {
  return draft.phone.trim() ? {} : { phone: t.required };
}

function GeneralFields({ draft, update, errors }: { draft: GeneralContent; update: Update<GeneralContent>; errors: Errors }) {
  const b = t.branding;
  return (
    <>
      <Card as="section" aria-labelledby="branding-logo" className="gap-6 p-5 md:p-6">
        <div className="flex flex-col gap-1">
          <h2 id="branding-logo" className="text-xl">
            {b.title}
          </h2>
          <p className="text-sm text-muted">{b.intro}</p>
        </div>
        <LogoField
          label={b.logoLabel}
          hint={b.logoHint}
          value={draft.logo}
          onChange={(logo) => update({ logo })}
          fallback={BUILT_IN_LOGO.light?.src ?? null}
          fallbackLabel={b.builtIn}
          resetLabel={b.useBuiltIn}
          surface="light"
        />
        {/* Without its own file, dark mode uses the new main logo; with neither uploaded, the built-in dark one. */}
        <LogoField
          label={b.darkLabel}
          hint={b.darkHint}
          value={draft.logoDark}
          onChange={(logoDark) => update({ logoDark })}
          fallback={draft.logo ? logoFileUrl(draft.logo) : (BUILT_IN_LOGO.dark ?? BUILT_IN_LOGO.light)?.src ?? null}
          fallbackLabel={draft.logo ? b.darkUsesMain : b.builtIn}
          resetLabel={draft.logo ? b.remove : b.useBuiltIn}
          surface="dark"
        />
        <LogoField
          label={b.shareLabel}
          hint={b.shareHint}
          value={draft.shareLogo}
          onChange={(shareLogo) => update({ shareLogo })}
          fallback={BUILT_IN_SHARE_LOGO}
          fallbackLabel={b.builtIn}
          resetLabel={b.useBuiltIn}
          surface="light"
          square
        />
      </Card>
      <GeneralTextFields draft={draft} update={update} errors={errors} />
    </>
  );
}

function GeneralTextFields({ draft, update, errors }: { draft: GeneralContent; update: Update<GeneralContent>; errors: Errors }) {
  return (
    <Card className="gap-5 p-5 md:p-6">
      <h2 className="text-xl">{t.general.title}</h2>
      <FormField label={t.general.phoneLabel} hint={t.general.phoneHint} required error={errors.phone}>
        <Input type="tel" autoComplete="off" value={draft.phone} onChange={(e) => update({ phone: e.target.value })} />
      </FormField>
      <RichTextEditor
        label={t.general.taglineLabel}
        hint={t.general.taglineHint}
        value={draft.tagline}
        onChange={(tagline) => update({ tagline })}
      />
    </Card>
  );
}

// ---------------------------------------------------------------------------
// The About page
// ---------------------------------------------------------------------------

function validateAbout(draft: AboutContent): Errors {
  const errors: Errors = {};
  if (!draft.lead.trim()) errors.lead = t.required;
  if (!draft.teamTitle.trim()) errors.teamTitle = t.required;
  if (!draft.valuesTitle.trim()) errors.valuesTitle = t.required;
  draft.team.forEach((member, index) => {
    if (!member.name.trim()) errors[`team.${index}.name`] = t.required;
  });
  draft.values.forEach((value, index) => {
    if (!value.title.trim()) errors[`values.${index}.title`] = t.required;
  });
  return errors;
}

/** Moves item `from` one place up (-1) or down (+1). */
function move<T>(items: T[], from: number, by: -1 | 1): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(from + by, 0, item);
  return next;
}

function AboutFields({ draft, update, errors }: { draft: AboutContent; update: Update<AboutContent>; errors: Errors }) {
  const a = t.about;
  const setMember = (index: number, change: Partial<AboutContent["team"][number]>) =>
    update({ team: draft.team.map((member, i) => (i === index ? { ...member, ...change } : member)) });
  const setValue = (index: number, change: Partial<AboutContent["values"][number]>) =>
    update({ values: draft.values.map((value, i) => (i === index ? { ...value, ...change } : value)) });

  return (
    <>
      <Card as="section" aria-labelledby="about-story" className="gap-5 p-5 md:p-6">
        <h2 id="about-story" className="text-xl">
          {a.storyTitle}
        </h2>
        <FormField label={a.leadLabel} hint={a.leadHint} required error={errors.lead}>
          <Input value={draft.lead} onChange={(e) => update({ lead: e.target.value })} />
        </FormField>
        <RichTextEditor label={a.storyLabel} value={draft.story} onChange={(story) => update({ story })} />
      </Card>

      <Card as="section" aria-labelledby="about-team" className="gap-5 p-5 md:p-6">
        <h2 id="about-team" className="text-xl">
          {a.teamTitle}
        </h2>
        <FormField label={a.teamTitleLabel} required error={errors.teamTitle}>
          <Input value={draft.teamTitle} onChange={(e) => update({ teamTitle: e.target.value })} />
        </FormField>
        <ol className="flex flex-col gap-4">
          {draft.team.map((member, index) => (
            <li key={index} className="flex flex-col gap-4 rounded-md border border-border p-4">
              <h3 className="text-base font-semibold">{a.member(index + 1)}</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label={a.nameLabel} required error={errors[`team.${index}.name`]}>
                  <Input value={member.name} onChange={(e) => setMember(index, { name: e.target.value })} />
                </FormField>
                <FormField label={a.roleLabel}>
                  <Input value={member.role} onChange={(e) => setMember(index, { role: e.target.value })} />
                </FormField>
              </div>
              <PhotoField
                label={a.photoLabel}
                folder="team"
                value={member.photo}
                alt={member.name}
                onChange={(photo) => setMember(index, { photo })}
              />
              <ItemActions
                index={index}
                count={draft.team.length}
                upLabel={a.moveUp(member.name)}
                downLabel={a.moveDown(member.name)}
                removeLabel={a.removeMember(member.name)}
                onMove={(by) => update({ team: move(draft.team, index, by) })}
                onRemove={() => update({ team: draft.team.filter((_, i) => i !== index) })}
              />
            </li>
          ))}
        </ol>
        <Button
          variant="outline"
          className="self-start"
          onClick={() => update({ team: [...draft.team, { name: "", role: "", photo: null }] })}
        >
          {a.addMember}
        </Button>
      </Card>

      <Card as="section" aria-labelledby="about-values" className="gap-5 p-5 md:p-6">
        <h2 id="about-values" className="text-xl">
          {a.valuesTitle}
        </h2>
        <FormField label={a.valuesTitleLabel} required error={errors.valuesTitle}>
          <Input value={draft.valuesTitle} onChange={(e) => update({ valuesTitle: e.target.value })} />
        </FormField>
        <ol className="flex flex-col gap-4">
          {draft.values.map((value, index) => (
            <li key={index} className="flex flex-col gap-4 rounded-md border border-border p-4">
              <h3 className="text-base font-semibold">{a.value(index + 1)}</h3>
              <FormField label={a.valueTitleLabel} required error={errors[`values.${index}.title`]}>
                <Input value={value.title} onChange={(e) => setValue(index, { title: e.target.value })} />
              </FormField>
              <RichTextEditor label={a.valueBodyLabel} value={value.body} onChange={(body) => setValue(index, { body })} />
              <ItemActions
                index={index}
                count={draft.values.length}
                upLabel={a.moveUp(value.title)}
                downLabel={a.moveDown(value.title)}
                removeLabel={a.removeValue(value.title)}
                onMove={(by) => update({ values: move(draft.values, index, by) })}
                onRemove={() => update({ values: draft.values.filter((_, i) => i !== index) })}
              />
            </li>
          ))}
        </ol>
        <Button
          variant="outline"
          className="self-start"
          onClick={() => update({ values: [...draft.values, { title: "", body: "" }] })}
        >
          {a.addValue}
        </Button>
      </Card>
    </>
  );
}

/** Move up, move down and remove, for one item of a list. */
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
      <Button size="sm" variant="ghost" disabled={index === 0} onClick={() => onMove(-1)}>
        {upLabel}
      </Button>
      <Button size="sm" variant="ghost" disabled={index === count - 1} onClick={() => onMove(1)}>
        {downLabel}
      </Button>
      <Button size="sm" variant="ghost" className="text-danger" onClick={onRemove}>
        {removeLabel}
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The Contact page
// ---------------------------------------------------------------------------

function validateContact(draft: ContactContent): Errors {
  const errors: Errors = {};
  if (!draft.useGeneralPhone && !draft.phone.trim()) errors.phone = t.required;
  if (draft.media === "photo" && !draft.photo) errors.photo = t.required;
  if (draft.media === "photo" && !draft.photoAlt.trim()) errors.photoAlt = t.required;
  if (draft.media === "map" && !draft.map) errors.map = t.contact.mapPinMissing;
  return errors;
}

function ContactFields({ draft, update, errors }: { draft: ContactContent; update: Update<ContactContent>; errors: Errors }) {
  const c = t.contact;
  // The place's name, kept while its pin is moved; the pin is kept only with a name.
  const [placeName, setPlaceName] = useState(draft.map?.label ?? "");

  return (
    <>
      <Card as="section" aria-labelledby="contact-phone" className="gap-5 p-5 md:p-6">
        <h2 id="contact-phone" className="text-xl">
          {c.phoneTitle}
        </h2>
        <FieldGroup label={c.phoneChoice}>
          <RadioGroup
            name="contact-phone"
            value={draft.useGeneralPhone ? "general" : "own"}
            onValueChange={(value) => update({ useGeneralPhone: value === "general" })}
            options={[
              { value: "general", label: c.useGeneralPhone },
              { value: "own", label: c.ownPhone },
            ]}
          />
        </FieldGroup>
        {!draft.useGeneralPhone && (
          <FormField label={c.phoneLabel} required error={errors.phone}>
            <Input type="tel" autoComplete="off" value={draft.phone} onChange={(e) => update({ phone: e.target.value })} />
          </FormField>
        )}
      </Card>

      <Card as="section" aria-labelledby="contact-details" className="gap-5 p-5 md:p-6">
        <h2 id="contact-details" className="sr-only">
          {content.contact.details.title}
        </h2>
        <RichTextEditor label={c.hoursLabel} value={draft.hours} onChange={(hours) => update({ hours })} />
        <RichTextEditor label={c.addressLabel} value={draft.address} onChange={(address) => update({ address })} />
      </Card>

      <Card as="section" aria-labelledby="contact-media" className="gap-5 p-5 md:p-6">
        <h2 id="contact-media" className="text-xl">
          {c.mediaTitle}
        </h2>
        <FieldGroup label={c.mediaChoice}>
          <RadioGroup
            name="contact-media"
            value={draft.media}
            onValueChange={(value) => update({ media: value as ContactContent["media"] })}
            options={(["placeholder", "photo", "map"] as const).map((value) => ({ value, label: c.media[value] }))}
          />
        </FieldGroup>

        {draft.media === "photo" && (
          <>
            <PhotoField label={c.photoLabel} folder="contact" value={draft.photo} alt={draft.photoAlt} onChange={(photo) => update({ photo })} />
            {errors.photo && (
              <p role="alert" className="text-sm font-medium text-danger">
                {errors.photo}
              </p>
            )}
            <FormField label={c.photoAltLabel} hint={c.photoAltHint} required error={errors.photoAlt}>
              <Input value={draft.photoAlt} onChange={(e) => update({ photoAlt: e.target.value })} />
            </FormField>
          </>
        )}

        {draft.media === "map" && (
          <>
            {!MAPS_API_KEY && <Alert variant="warning" title={c.mapNeedsKey} />}
            <FormField label={c.mapLabel} hint={c.mapHint} required error={errors.map}>
              <PlaceInput
                mapLabel={c.mapPicker}
                defaultValue={placeName}
                placeholder={c.mapPlaceholder}
                initialPoint={draft.map ? pointToText(draft.map) : undefined}
                onChange={(event) => {
                  const label = event.target.value;
                  setPlaceName(label);
                  update((current) => (current.map ? { map: { ...current.map, label } } : {}));
                }}
                onPointChange={(point) => {
                  const spot = pointFromText(point);
                  update({ map: spot ? { ...spot, label: placeName } : null });
                }}
              />
            </FormField>
          </>
        )}
      </Card>
    </>
  );
}

// ---------------------------------------------------------------------------
// The legal pages
// ---------------------------------------------------------------------------

function validateLegal(draft: LegalContent): Errors {
  const errors: Errors = {};
  if (!draft.title.trim()) errors.title = t.required;
  if (!draft.body.trim()) errors.body = t.required;
  return errors;
}

function LegalFields({
  draft,
  update,
  errors,
  placeholder,
}: {
  draft: LegalContent;
  update: Update<LegalContent>;
  errors: Errors;
  placeholder: boolean;
}) {
  const l = t.legal;
  return (
    <Card className="gap-5 p-5 md:p-6">
      {placeholder && <Alert variant="warning" title={l.placeholderNote} />}
      <FormField label={l.titleLabel} required error={errors.title}>
        <Input value={draft.title} onChange={(e) => update({ title: e.target.value })} />
      </FormField>
      <FormField label={l.subtitleLabel}>
        <Input value={draft.subtitle} onChange={(e) => update({ subtitle: e.target.value })} />
      </FormField>
      <RichTextEditor
        label={l.bodyLabel}
        hint={l.bodyHint}
        headings
        value={draft.body}
        onChange={(body) => update({ body })}
        error={errors.body}
      />
    </Card>
  );
}
