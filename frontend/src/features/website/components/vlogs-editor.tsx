"use client";

import { useEffect, useState, type FormEvent } from "react";
import { format } from "date-fns";
import {
  Badge,
  Button,
  Card,
  ConfirmModal,
  EmptyState,
  ErrorState,
  FormField,
  ImageIcon,
  Input,
  NewTabLink,
  Skeleton,
  Switch,
  Textarea,
} from "@/components/ui";
import { content } from "@/content";
import { BUNNY_CDN_HOST, bunnyThumbnailUrl, formatDuration, type Vlog, type VlogInput, type VlogStatus } from "@/lib/vlogs";
import { useAdminVlogs, useVlogMutations } from "../hooks/use-vlogs";

const t = content.admin.website.vlogs;

const statusVariant: Record<VlogStatus, "neutral" | "info" | "success" | "danger"> = {
  uploading: "neutral",
  processing: "info",
  ready: "success",
  failed: "danger",
};

/**
 * Website editor → Vlogs: the videos on the Vlogs page, newest first. Staff add one (the file uploads from
 * their browser straight to Bunny Stream), edit its text, switch it on or off for the website once Bunny has
 * processed it, or delete it (and its video on Bunny). Needs "Manage vlogs".
 */
export function VlogsEditor() {
  const { data, isError, refetch } = useAdminVlogs();
  const { setPublished, remove } = useVlogMutations();
  const [editing, setEditing] = useState<Vlog | "new" | null>(null);
  const [deleting, setDeleting] = useState<Vlog | null>(null);

  if (editing) {
    const vlog = editing === "new" ? null : (data?.find((item) => item.id === editing.id) ?? editing);
    return <VlogForm key={vlog?.id ?? "new"} vlog={vlog} onClose={() => setEditing(null)} />;
  }

  return (
    <Card as="section" aria-labelledby="vlogs-title" className="max-w-5xl gap-5 p-5 md:p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex flex-col gap-1">
          <h2 id="vlogs-title" className="text-xl">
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
        <div className="flex flex-col gap-3" aria-hidden="true">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : data.length === 0 ? (
        <EmptyState title={t.emptyTitle} description={t.emptyDescription} />
      ) : (
        <ul className="flex flex-col gap-2">
          {data.map((vlog) => (
            <li key={vlog.id} className="flex flex-col gap-3 rounded-md border border-border p-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Thumbnail vlog={vlog} />
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="truncate font-semibold">{vlog.title}</span>
                  <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
                    <Badge variant={statusVariant[vlog.status]}>{t.status[vlog.status]}</Badge>
                    {[vlog.author, format(new Date(`${vlog.uploadedOn}T00:00:00`), "MMM d, yyyy"), formatDuration(vlog.durationSeconds)]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  {vlog.status !== "ready" && <span className="text-xs text-muted">{t.statusHint[vlog.status]}</span>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="mr-2 flex items-center gap-2">
                  <Switch
                    aria-label={t.showSwitch(vlog.title)}
                    checked={vlog.published}
                    disabled={setPublished.isPending || (vlog.status !== "ready" && !vlog.published)}
                    onCheckedChange={(published) => setPublished.mutate({ id: vlog.id, published })}
                  />
                  <span className="w-14 text-sm">{vlog.published ? t.shown : t.hidden}</span>
                </div>
                <Button size="sm" variant="outline" aria-label={t.editLabel(vlog.title)} onClick={() => setEditing(vlog)}>
                  {t.edit}
                </Button>
                <Button size="sm" variant="ghost" className="text-danger" aria-label={t.deleteLabel(vlog.title)} onClick={() => setDeleting(vlog)}>
                  {t.delete}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <NewTabLink href="/vlogs" className="self-start text-sm">
        {t.viewPage}
      </NewTabLink>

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

function Thumbnail({ vlog }: { vlog: Vlog }) {
  const src = vlog.status === "ready" && BUNNY_CDN_HOST ? bunnyThumbnailUrl(vlog.bunnyVideoId) : "";
  return (
    <div className="grid aspect-video w-24 shrink-0 place-items-center overflow-hidden rounded-sm border border-border bg-surface-muted">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- Bunny's own thumbnail, served by Bunny
        <img src={src} alt="" className="size-full object-cover" />
      ) : (
        <ImageIcon className="size-5 text-muted" aria-label={t.noThumbnail} />
      )}
    </div>
  );
}

const today = () => format(new Date(), "yyyy-MM-dd");

/** Adding a vlog (with its video) or editing one's text. */
function VlogForm({ vlog, onClose }: { vlog: Vlog | null; onClose: () => void }) {
  const f = t.form;
  const { add, save } = useVlogMutations();
  const [values, setValues] = useState<VlogInput>({
    title: vlog?.title ?? "",
    author: vlog?.author ?? "",
    uploadedOn: vlog?.uploadedOn ?? today(),
    description: vlog?.description ?? "",
  });
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [errors, setErrors] = useState<{ title?: string; video?: string }>({});
  const busy = add.isPending || save.isPending;
  const uploading = add.isPending && progress !== null;

  // Leaving the page mid-upload stops it, so the browser asks first.
  useEffect(() => {
    if (!uploading) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [uploading]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = {
      title: values.title.trim() ? undefined : f.titleRequired,
      video: vlog || file ? undefined : f.videoRequired,
    };
    setErrors(next);
    if (next.title || next.video) return;

    if (vlog) {
      save.mutate({ id: vlog.id, input: values }, { onSuccess: onClose });
    } else if (file) {
      setProgress(0);
      add.mutate(
        { input: values, file, onProgress: setProgress },
        { onSuccess: onClose, onError: () => setProgress(null) },
      );
    }
  }

  const set = (key: keyof VlogInput) => (value: string) => setValues((current) => ({ ...current, [key]: value }));

  return (
    <Card as="section" aria-labelledby="vlog-form-title" className="max-w-3xl gap-5 p-5 md:p-6">
      <h2 id="vlog-form-title" className="text-xl">
        {vlog ? f.editTitle : f.addTitle}
      </h2>
      <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
        {!vlog && (
          <FormField label={f.video} hint={f.videoHint} error={errors.video} required>
            <Input
              type="file"
              accept="video/*"
              disabled={busy}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </FormField>
        )}
        <FormField label={f.titleLabel} error={errors.title} required>
          <Input value={values.title} maxLength={150} disabled={busy} onChange={(e) => set("title")(e.target.value)} />
        </FormField>
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField label={f.author} hint={f.authorHint}>
            <Input value={values.author} maxLength={80} disabled={busy} onChange={(e) => set("author")(e.target.value)} />
          </FormField>
          <FormField label={f.date}>
            <Input type="date" value={values.uploadedOn} disabled={busy} onChange={(e) => set("uploadedOn")(e.target.value || today())} />
          </FormField>
        </div>
        <FormField label={f.description} hint={f.descriptionHint}>
          <Textarea rows={6} value={values.description} maxLength={5000} disabled={busy} onChange={(e) => set("description")(e.target.value)} />
        </FormField>

        {uploading && (
          <div className="flex flex-col gap-2" role="status">
            <progress value={progress ?? 0} max={100} className="h-2 w-full accent-primary" aria-label={f.uploading(progress ?? 0)} />
            <p className="text-sm text-muted">
              {f.uploading(progress ?? 0)} {f.leaveWarning}
            </p>
          </div>
        )}
        {!vlog && !uploading && <p className="text-sm text-muted">{f.publishNote}</p>}

        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={busy}>
            {vlog ? f.save : f.submit}
          </Button>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {f.cancel}
          </Button>
        </div>
      </form>
    </Card>
  );
}
