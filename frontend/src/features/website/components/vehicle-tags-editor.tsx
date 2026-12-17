"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ConfirmModal, EmptyState, ErrorState, FieldGroup, FormField, Input, Modal, Skeleton } from "@/components/ui";
import { content } from "@/content";
import { VehicleTagChip } from "@/features/vehicles/components/vehicle-tags";
import { cn } from "@/lib/cn";
import {
  emptyVehicleTag,
  MAX_TAG_LABEL,
  MAX_TAG_SYMBOL,
  SUGGESTED_TAG_SYMBOLS,
  TAG_COLOR_CLASS,
  TAG_COLORS,
  type VehicleTagInput,
} from "@/lib/vehicle-tags";
import type { Vehicle, VehicleTag } from "@/types";
import { useVehicleTagMutations, useVehicleTags } from "../hooks/use-vehicle-editor";

const t = content.admin.website.vehicles.tags;

/**
 * Website editor → Vehicles → Tags: the tags staff tick on each car ("⚙️ Automatic", "⛽ Diesel"), in the order
 * every car shows them. Each one is added, changed (words, symbol, colour), moved and deleted on its own.
 * `vehicles` is only used to say how many cars have each tag.
 */
export function VehicleTagsEditor({ vehicles }: { vehicles: Vehicle[] | undefined }) {
  const { data, isError, refetch } = useVehicleTags();
  const { reorder, remove } = useVehicleTagMutations();
  const [editing, setEditing] = useState<VehicleTag | "new" | null>(null);
  const [deleting, setDeleting] = useState<VehicleTag | null>(null);

  const usedBy = (tag: VehicleTag) => vehicles?.filter((vehicle) => vehicle.tagIds.includes(tag.id)).length ?? 0;

  function move(index: number, by: -1 | 1) {
    if (!data) return;
    const ids = data.map((tag) => tag.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    reorder.mutate(ids);
  }

  return (
    <Card as="section" aria-labelledby="vehicle-tags-title" className="max-w-5xl gap-5 p-5 md:p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-1">
          <h2 id="vehicle-tags-title" className="text-xl">
            {t.title}
          </h2>
          <p className="max-w-narrow text-muted">{t.description}</p>
        </div>
        <Button className="self-start" onClick={() => setEditing("new")}>
          {t.add}
        </Button>
      </div>

      {isError && !data ? (
        <ErrorState onRetry={() => refetch()} />
      ) : !data ? (
        <div className="flex flex-col gap-2" aria-hidden="true">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : data.length === 0 ? (
        <EmptyState title={t.emptyTitle} description={t.emptyDescription} />
      ) : (
        <ol className="flex flex-col gap-2">
          {data.map((tag, index) => (
            <li key={tag.id} className="flex flex-col gap-3 rounded-md border border-border p-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
                <VehicleTagChip tag={tag} />
                <span className="text-sm text-muted">{t.usedBy(usedBy(tag))}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t.moveUp(tag.label)}
                  disabled={index === 0 || reorder.isPending}
                  onClick={() => move(index, -1)}
                >
                  {content.admin.website.vehicles.up}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t.moveDown(tag.label)}
                  disabled={index === data.length - 1 || reorder.isPending}
                  onClick={() => move(index, 1)}
                >
                  {content.admin.website.vehicles.down}
                </Button>
                <Button size="sm" variant="outline" aria-label={t.editLabel(tag.label)} onClick={() => setEditing(tag)}>
                  {content.admin.website.vehicles.edit}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-danger"
                  aria-label={t.deleteLabel(tag.label)}
                  onClick={() => setDeleting(tag)}
                >
                  {content.admin.website.vehicles.delete}
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}

      <Modal
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title={editing === "new" ? t.addTitle : t.editTitle}
        size="md"
      >
        {editing !== null && (
          <TagForm key={editing === "new" ? "new" : editing.id} tag={editing === "new" ? null : editing} onDone={() => setEditing(null)} />
        )}
      </Modal>

      <ConfirmModal
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t.deleteTitle}
        description={t.deleteDescription(deleting ? usedBy(deleting) : 0)}
        confirmLabel={content.admin.website.vehicles.delete}
        cancelLabel={content.admin.common.cancel}
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
      />
    </Card>
  );
}

/** One tag's words, symbol and colour, with a live preview. */
function TagForm({ tag, onDone }: { tag: VehicleTag | null; onDone: () => void }) {
  const { save } = useVehicleTagMutations();
  const [draft, setDraft] = useState<VehicleTagInput>(
    tag ? { label: tag.label, symbol: tag.symbol, color: tag.color } : emptyVehicleTag(),
  );
  const [showErrors, setShowErrors] = useState(false);
  const update = (change: Partial<VehicleTagInput>) => setDraft((current) => ({ ...current, ...change }));
  const labelError = draft.label.trim() ? undefined : content.admin.website.required;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (labelError) {
      setShowErrors(true);
      return;
    }
    save.mutate(
      { id: tag?.id ?? null, input: { label: draft.label.trim(), symbol: draft.symbol.trim(), color: draft.color } },
      { onSuccess: onDone },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <FormField label={t.label} hint={t.labelHint} required error={showErrors ? labelError : undefined}>
        <Input value={draft.label} maxLength={MAX_TAG_LABEL} autoComplete="off" onChange={(e) => update({ label: e.target.value })} />
      </FormField>

      <div className="flex flex-col gap-2">
        <FormField label={t.symbol} hint={t.symbolHint}>
          <Input
            value={draft.symbol}
            maxLength={MAX_TAG_SYMBOL}
            autoComplete="off"
            spellCheck={false}
            className="max-w-40"
            onChange={(e) => update({ symbol: e.target.value })}
          />
        </FormField>
        <div role="group" aria-label={t.symbolSuggestions} className="flex flex-wrap gap-1.5">
          <Button size="sm" variant={draft.symbol === "" ? "secondary" : "ghost"} aria-pressed={draft.symbol === ""} onClick={() => update({ symbol: "" })}>
            {t.noSymbol}
          </Button>
          {SUGGESTED_TAG_SYMBOLS.map((symbol) => (
            <Button
              key={symbol}
              size="sm"
              variant={draft.symbol === symbol ? "secondary" : "ghost"}
              aria-pressed={draft.symbol === symbol}
              aria-label={t.useSymbol(symbol)}
              className="text-base"
              onClick={() => update({ symbol })}
            >
              {symbol}
            </Button>
          ))}
        </div>
      </div>

      <FieldGroup label={t.color}>
        <div className="flex flex-wrap gap-2">
          {TAG_COLORS.map((color) => (
            <label
              key={color}
              className={cn(
                "inline-flex cursor-pointer items-center rounded-full border px-3 py-1 text-sm font-medium",
                "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2",
                TAG_COLOR_CLASS[color],
                draft.color === color && "ring-2 ring-foreground ring-offset-2 ring-offset-card",
              )}
            >
              <input
                type="radio"
                name="tag-color"
                value={color}
                checked={draft.color === color}
                onChange={() => update({ color })}
                className="sr-only"
              />
              {t.colors[color]}
            </label>
          ))}
        </div>
      </FieldGroup>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t.preview}</span>
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-background p-3">
          <VehicleTagChip tag={{ label: draft.label.trim() || t.previewEmpty, symbol: draft.symbol.trim(), color: draft.color }} />
          <VehicleTagChip size="xs" tag={{ label: draft.label.trim() || t.previewEmpty, symbol: draft.symbol.trim(), color: draft.color }} />
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="outline" onClick={onDone} disabled={save.isPending}>
          {content.admin.common.cancel}
        </Button>
        <Button type="submit" loading={save.isPending}>
          {t.save}
        </Button>
      </div>
    </form>
  );
}
