"use client";

import { useId, useState, type ReactNode } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  BoldIcon,
  Button,
  Input,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  NumberedListIcon,
  QuoteIcon,
  RedoIcon,
  StrikeIcon,
  UnderlineIcon,
  UndoIcon,
} from "@/components/ui";
import { content } from "@/content";
import { cn } from "@/lib/cn";

const t = content.admin.website.editor;

/** A link the website accepts (src/lib/rich-text.ts keeps only these). */
const LINK_ADDRESS = /^(https?:\/\/\S+|mailto:\S+@\S+|tel:\+?[\d\s()-]+)$/i;

/**
 * A formatted-text field for the Website editor: bold, italic, underline, strikethrough, lists, quotes,
 * links and (with `headings`) headings, with a toolbar and the usual shortcuts (Ctrl+B, Ctrl+I, …).
 * Gives back HTML; the website cleans it again before showing it. Built on Tiptap.
 */
export function RichTextEditor({
  label,
  hint,
  value,
  onChange,
  headings = false,
  error,
  className,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (html: string) => void;
  /** Offer Heading and Subheading (the legal pages, whose sections each start with one). */
  headings?: boolean;
  error?: string;
  className?: string;
}) {
  const id = useId();
  const labelId = `${id}-label`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(" ") || undefined;

  const editor = useEditor({
    // Rendered in the browser only: the editor needs the page to exist first.
    immediatelyRender: false,
    // The toolbar shows what applies where the cursor is, so it follows every change.
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({
        heading: headings ? { levels: [2, 3] } : false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: "https", protocols: ["mailto", "tel"] },
      }),
    ],
    content: value,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": labelId,
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
        ...(error ? { "aria-invalid": "true" } : {}),
        class: cn(
          "min-h-28 rounded-b-md px-3 py-2 text-base text-foreground focus:outline-none",
          "[&_p]:my-1 [&_ul]:list-disc [&_ol]:list-decimal [&_ul,&_ol]:my-1 [&_ul,&_ol]:pl-6",
          "[&_h2]:mt-3 [&_h2]:mb-1 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:mt-2 [&_h3]:text-lg [&_h3]:font-semibold",
          "[&_blockquote]:border-l-2 [&_blockquote]:border-border-strong [&_blockquote]:pl-3",
          "[&_a]:text-link [&_a]:underline",
        ),
      },
    },
    onUpdate: ({ editor: current }) => onChange(current.isEmpty ? "" : current.getHTML()),
  });

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div id={labelId} className="text-sm font-medium text-foreground">
        {label}
      </div>
      <div
        className={cn(
          "rounded-md border border-border-strong bg-field has-[.ProseMirror:focus]:outline-2 has-[.ProseMirror:focus]:outline-offset-2 has-[.ProseMirror:focus]:outline-ring",
          error && "border-2 border-danger",
        )}
      >
        <Toolbar editor={editor} field={label} headings={headings} />
        {editor ? <EditorContent editor={editor} /> : <div className="min-h-28" aria-hidden="true" />}
      </div>
      {hint && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active === undefined ? undefined : active}
      disabled={disabled}
      // Keeps the text selected while a button is clicked.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-md text-sm font-semibold text-foreground transition-colors duration-(--duration-fast)",
        "hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40",
        active && "bg-secondary text-secondary-foreground",
      )}
    >
      {children}
    </button>
  );
}

/** The buttons above the text. Each shows whether it applies where the cursor is. */
function Toolbar({ editor, field, headings }: { editor: Editor | null; field: string; headings: boolean }) {
  const [linking, setLinking] = useState(false);

  if (!editor) {
    return <div role="toolbar" aria-label={t.toolbar(field)} className="h-11 border-b border-border" />;
  }
  const chain = () => editor.chain().focus();
  // Read on every render: the editor re-renders this on each change (shouldRerenderOnTransaction).
  const state = {
    bold: editor.isActive("bold"),
    italic: editor.isActive("italic"),
    underline: editor.isActive("underline"),
    strike: editor.isActive("strike"),
    bulletList: editor.isActive("bulletList"),
    orderedList: editor.isActive("orderedList"),
    blockquote: editor.isActive("blockquote"),
    heading2: editor.isActive("heading", { level: 2 }),
    heading3: editor.isActive("heading", { level: 3 }),
    link: editor.isActive("link"),
    href: (editor.getAttributes("link").href as string | undefined) ?? "",
    canUndo: editor.can().undo(),
    canRedo: editor.can().redo(),
  };

  return (
    <div className="border-b border-border">
      <div role="toolbar" aria-label={t.toolbar(field)} className="flex flex-wrap items-center gap-0.5 p-1">
        <ToolButton label={t.bold} active={state.bold} onClick={() => chain().toggleBold().run()}>
          <BoldIcon />
        </ToolButton>
        <ToolButton label={t.italic} active={state.italic} onClick={() => chain().toggleItalic().run()}>
          <ItalicIcon />
        </ToolButton>
        <ToolButton label={t.underline} active={state.underline} onClick={() => chain().toggleUnderline().run()}>
          <UnderlineIcon />
        </ToolButton>
        <ToolButton label={t.strike} active={state.strike} onClick={() => chain().toggleStrike().run()}>
          <StrikeIcon />
        </ToolButton>
        <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
        {headings && (
          <>
            <ToolButton label={t.heading} active={state.heading2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
              H2
            </ToolButton>
            <ToolButton label={t.subheading} active={state.heading3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
              H3
            </ToolButton>
          </>
        )}
        <ToolButton label={t.bulletList} active={state.bulletList} onClick={() => chain().toggleBulletList().run()}>
          <ListIcon />
        </ToolButton>
        <ToolButton label={t.orderedList} active={state.orderedList} onClick={() => chain().toggleOrderedList().run()}>
          <NumberedListIcon />
        </ToolButton>
        <ToolButton label={t.quote} active={state.blockquote} onClick={() => chain().toggleBlockquote().run()}>
          <QuoteIcon />
        </ToolButton>
        <ToolButton label={t.link} active={state.link || linking} onClick={() => setLinking((open) => !open)}>
          <LinkIcon />
        </ToolButton>
        <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
        <ToolButton label={t.undo} disabled={!state.canUndo} onClick={() => chain().undo().run()}>
          <UndoIcon />
        </ToolButton>
        <ToolButton label={t.redo} disabled={!state.canRedo} onClick={() => chain().redo().run()}>
          <RedoIcon />
        </ToolButton>
      </div>
      {linking && (
        <LinkForm
          initial={state.href}
          onApply={(href) => {
            const selectionEmpty = editor.state.selection.empty;
            if (selectionEmpty && !state.link) {
              // No text selected: the address itself becomes the link's text.
              chain().insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] }).run();
            } else {
              chain().extendMarkRange("link").setLink({ href }).run();
            }
            setLinking(false);
          }}
          onRemove={
            state.link
              ? () => {
                  chain().extendMarkRange("link").unsetLink().run();
                  setLinking(false);
                }
              : undefined
          }
          onCancel={() => {
            setLinking(false);
            editor.commands.focus();
          }}
        />
      )}
    </div>
  );
}

/** Asking for a link's address, under the toolbar. */
function LinkForm({
  initial,
  onApply,
  onRemove,
  onCancel,
}: {
  initial: string;
  onApply: (href: string) => void;
  onRemove?: () => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [href, setHref] = useState(initial);
  const [invalid, setInvalid] = useState(false);

  function apply() {
    const trimmed = href.trim();
    if (!LINK_ADDRESS.test(trimmed)) {
      setInvalid(true);
      return;
    }
    onApply(trimmed);
  }

  return (
    <div className="flex flex-col gap-2 border-t border-border p-2">
      <label htmlFor={`${id}-href`} className="text-sm font-medium">
        {t.linkLabel}
      </label>
      <Input
        id={`${id}-href`}
        type="text"
        inputMode="url"
        autoFocus
        value={href}
        aria-invalid={invalid || undefined}
        aria-describedby={`${id}-hint`}
        onChange={(event) => {
          setHref(event.target.value);
          setInvalid(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            apply();
          }
          if (event.key === "Escape") onCancel();
        }}
      />
      <p id={`${id}-hint`} className={cn("text-sm", invalid ? "font-medium text-danger" : "text-muted")}>
        {invalid ? t.linkInvalid : t.linkHint}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={apply}>
          {t.linkApply}
        </Button>
        {onRemove && (
          <Button size="sm" variant="outline" onClick={onRemove}>
            {t.linkRemove}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {t.cancel}
        </Button>
      </div>
    </div>
  );
}
