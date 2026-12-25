/**
 * What only the team sees beside a conversation: notes, labels and saved replies (drawings: docs/design/reference/missing-screens, `note` and
 * `labels`). Built from the shared drawer (ResponsivePanel), Item rows, Checkbox, Input, Textarea and DropdownMenu; no new kit item.
 * Notes: docs/ui-sources/inbox-team.md.
 */
"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { MessageSquareText, Pencil, Plus, StickyNote, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ResponsivePanel } from "@/components/responsive-panel";
import { SocialApiError } from "@/lib/social/api";
import type { InboxApi, InboxLabel, InboxNote, SavedReply } from "@/lib/social/inbox";
import { cn } from "@/lib/utils";

/** A label has no colour of its own: its place in the ministry's list picks one. */
const dots = ["bg-[var(--hv-tile-blue)]", "bg-[var(--hv-tile-green)]", "bg-[var(--hv-tile-orange)]", "bg-[var(--hv-tile-violet)]", "bg-[var(--hv-tile-rose)]", "bg-[var(--hv-tile-teal)]"];
const dotOf = (labels: readonly InboxLabel[], id: string) => dots[Math.max(0, labels.findIndex((label) => label.id === id)) % dots.length];
const drawerButton = "h-12 w-full rounded-full text-base";
/** The drawing's list: one soft grey card, a thin line between rows, and the "new" row in blue. */
const card = "m-0 list-none divide-y divide-foreground/10 overflow-hidden rounded-[18px] bg-muted p-0";
const newRow = "flex min-h-14 w-full items-center gap-3 px-4 text-[15px] font-semibold text-[var(--hv-accent-text)] focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 focus-visible:outline-none";

/** The labels on this conversation, above its messages. */
export function LabelChips({ labels, chosen, onOpen }: { labels: readonly InboxLabel[]; chosen: readonly string[]; onOpen: () => void }) {
  const t = useTranslations("SocialInbox.team"), mine = labels.filter((label) => chosen.includes(label.id));
  if (!mine.length) return null;
  return <ul className="mb-3 flex flex-wrap gap-2 p-0" aria-label={t("labels")} data-testid="thread-labels">
    {mine.map((label, index) => <li key={label.id} className="list-none"><button type="button" onClick={onOpen} className={cn("relative inline-flex min-h-7 items-center rounded-full px-3 text-xs font-medium after:absolute after:-inset-2 after:content-[''] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
      index === 0 ? "bg-primary/10 text-[var(--hv-accent-text)]" : "bg-[var(--hv-label-rest)] text-muted-foreground")}>{label.name}</button></li>)}
  </ul>;
}

export function LabelsPanel({ open, onOpenChange, labels, chosen, api, busy, onToggle, onCreated }: {
  open: boolean; onOpenChange: (open: boolean) => void; labels: readonly InboxLabel[]; chosen: readonly string[]; api: InboxApi; busy: boolean;
  onToggle: (labelId: string, value: boolean) => void; /** A new label was made: read the list again and put it on this conversation. */ onCreated: (label: InboxLabel) => void;
}) {
  const t = useTranslations("SocialInbox.team");
  const [adding, setAdding] = useState(false), [name, setName] = useState(""), [saving, setSaving] = useState(false), [error, setError] = useState("");
  async function create() {
    setSaving(true); setError("");
    try { const { label } = await api.createLabel(name.trim()); setName(""); setAdding(false); onCreated(label); }
    catch (cause) { setError(cause instanceof SocialApiError && cause.conflict ? t("labelTaken") : t("failed")); }
    finally { setSaving(false); }
  }
  return <ResponsivePanel open={open} onOpenChange={(next) => { if (!next) { setAdding(false); setError(""); } onOpenChange(next); }} title={t("labels")} name="data-labels-panel" busy={saving} plainFooter fit
    footer={<div className="px-1 pb-1"><Button type="button" className={drawerButton} onClick={() => onOpenChange(false)}>{t("done")}</Button></div>}>
    <ul className={card}>
      {labels.map((label) => <li key={label.id}><label className="flex min-h-14 cursor-pointer items-center gap-3 px-4">
        <span aria-hidden="true" className={cn("size-3 shrink-0 rounded-full", dotOf(labels, label.id))} /><span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{label.name}</span>
        <Checkbox checked={chosen.includes(label.id)} disabled={busy} onCheckedChange={(value) => onToggle(label.id, value === true)} />
      </label></li>)}
      <li>{adding ? <form className="space-y-2 px-4 py-3" onSubmit={(event) => { event.preventDefault(); if (name.trim()) void create(); }}>
        <Field><FieldLabel htmlFor="inbox-label-name">{t("labelName")}</FieldLabel><Input id="inbox-label-name" autoFocus value={name} maxLength={80} className="min-h-11" onChange={(event) => setName(event.target.value)} /></Field>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <Button type="submit" variant="secondary" className="min-h-11" disabled={saving || !name.trim()}>{t("add")}</Button></form>
        : <button type="button" className={newRow} onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" className="size-4" />{t("newLabel")}</button>}</li>
    </ul>
  </ResponsivePanel>;
}

/** The team's notes on one conversation, read again whenever `refresh` changes. */
export function useNotes(api: InboxApi, itemId: string, refresh: number) {
  const [notes, setNotes] = useState<InboxNote[]>([]), [round, setRound] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api.notes(itemId, controller.signal).then((result) => setNotes(result.notes)).catch(() => undefined);
    return () => controller.abort();
  }, [api, itemId, refresh, round]);
  return { notes, reload: useCallback(() => setRound((value) => value + 1), []) };
}

/** Notes under the messages, oldest first, clearly apart from them. A person can open their own to change or delete it. */
export function TeamNotes({ notes, me, people, onEdit }: { notes: readonly InboxNote[]; me: string; people: readonly { id: string; name: string }[]; onEdit: (note: InboxNote) => void }) {
  const t = useTranslations("SocialInbox.team");
  if (!notes.length) return null;
  return <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0" aria-label={t("notes")} data-testid="team-notes">
    {[...notes].reverse().map((note) => {
      const mine = note.authorId === me, author = mine ? t("you") : people.find((person) => person.id === note.authorId)?.name ?? t("teammate");
      const body = <><span className="block text-[13px]">{t("noteFrom", { name: author })}</span><span className="mt-1 block whitespace-pre-wrap break-words text-sm">{note.note}</span></>;
      const box = "block w-full rounded-[18px] bg-[var(--hv-note)] px-4 py-3 text-start text-[var(--hv-note-fg)]";
      return <li key={note.id} data-testid="team-note">{mine ? <button type="button" className={cn(box, "focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none")} onClick={() => onEdit(note)}>{body}</button> : <div className={box}>{body}</div>}</li>;
    })}
  </ul>;
}

/** A new note, or one of the person's own to change or delete. */
export function NotePanel({ note, onClose, onSave, onDelete }: { note: InboxNote | "new"; onClose: () => void; /** An error sentence, or nothing when it saved. */ onSave: (text: string) => Promise<string | null>; onDelete: () => Promise<string | null> }) {
  const t = useTranslations("SocialInbox.team");
  const [text, setText] = useState(note === "new" ? "" : note.note), [saving, setSaving] = useState(false), [error, setError] = useState("");
  async function run(action: () => Promise<string | null>) {
    setSaving(true); setError("");
    const problem = await action();
    setSaving(false);
    if (problem) setError(problem); else onClose();
  }
  return <ResponsivePanel open onOpenChange={(next) => { if (!next) onClose(); }} title={note === "new" ? t("newNote") : t("editNote")} name="data-note-panel" busy={saving}
    footer={<div className="space-y-1 px-1 pb-1">
      <Button type="button" className={drawerButton} disabled={saving || !text.trim()} onClick={() => void run(() => onSave(text.trim()))}>{t("saveNote")}</Button>
      {note !== "new" && <Button type="button" variant="ghost" className="min-h-11 w-full text-destructive hover:text-destructive" disabled={saving} onClick={() => void run(onDelete)}>{t("deleteNote")}</Button>}
    </div>}>
    <div className="space-y-2 px-1">
      <label htmlFor="inbox-note" className="block text-sm text-muted-foreground">{t("onlyTeam")}</label>
      <Textarea id="inbox-note" autoFocus value={text} maxLength={5000} rows={5} className="min-h-28" onChange={(event) => setText(event.target.value)} />
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </div>
  </ResponsivePanel>;
}

/** `{{name}}` in a saved reply is filled by the person before it is used. */
const fill = (template: string, values: Record<string, string>) => template.replace(/{{\s*([a-zA-Z][a-zA-Z0-9_]{0,39})\s*}}/g, (_match, key: string) => values[key] ?? "");

/** Saved replies: choose one to put it in the reply box (nothing is sent), or write, change and remove them. */
export function SavedRepliesPanel({ api, onClose, onUse }: { api: InboxApi; onClose: () => void; onUse: (text: string) => void }) {
  const t = useTranslations("SocialInbox.team");
  const [replies, setReplies] = useState<SavedReply[] | null>(null), [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<SavedReply | "new" | null>(null), [filling, setFilling] = useState<SavedReply | null>(null);
  const [name, setName] = useState(""), [template, setTemplate] = useState(""), [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false), [error, setError] = useState(""), [round, setRound] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api.savedReplies(controller.signal).then((result) => { setReplies(result.replies); setFailed(false); }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [api, round]);
  function edit(reply: SavedReply | "new") { setError(""); setEditing(reply); setName(reply === "new" ? "" : reply.name); setTemplate(reply === "new" ? "" : reply.template); }
  function choose(reply: SavedReply) {
    if (reply.variables.length) { setValues({}); setFilling(reply); return; }
    onUse(reply.template); onClose();
  }
  async function change(body: Parameters<InboxApi["saveReply"]>[0]) {
    setSaving(true); setError("");
    try { await api.saveReply(body); setEditing(null); setRound((value) => value + 1); }
    catch (cause) {
      // A teammate changed it meanwhile: take their version so that saving again works, keeping what was typed here.
      if (cause instanceof SocialApiError && cause.conflict && editing && editing !== "new") {
        const fresh = await api.savedReplies().then((result) => result.replies, () => null);
        if (fresh) { setReplies(fresh); setEditing(fresh.find((reply) => reply.id === editing.id) ?? null); }
        setError(t("replyChanged"));
      } else setError(cause instanceof SocialApiError && (cause.status === 422 || cause.status === 400) ? t("replyInvalid") : t("failed"));
    }
    finally { setSaving(false); }
  }
  const footer = editing ? <div className="space-y-1 px-1 pb-1">
    <Button type="button" className={drawerButton} disabled={saving || !name.trim() || !template.trim()} onClick={() => void change(editing === "new" ? { action: "create", name: name.trim(), template: template.trim() } : { action: "update", id: editing.id, version: editing.version, name: name.trim(), template: template.trim() })}>{t("saveReply")}</Button>
    {editing !== "new" && <Button type="button" variant="ghost" className="min-h-11 w-full text-destructive hover:text-destructive" disabled={saving} onClick={() => void change({ action: "archive", id: editing.id, version: editing.version })}>{t("removeReply")}</Button>}
  </div> : filling ? <div className="px-1 pb-1"><Button type="button" className={drawerButton} disabled={filling.variables.some((key) => !values[key]?.trim())} onClick={() => { onUse(fill(filling.template, values)); onClose(); }}>{t("useReply")}</Button></div> : undefined;
  return <ResponsivePanel open onOpenChange={(next) => { if (next) return; if (editing) setEditing(null); else if (filling) setFilling(null); else onClose(); }}
    title={editing ? (editing === "new" ? t("newReply") : t("editReply")) : filling ? filling.name : t("savedReplies")} name="data-saved-replies" busy={saving} footer={footer}>
    {editing ? <div className="space-y-3 px-1">
      <Field><FieldLabel htmlFor="inbox-reply-name">{t("replyName")}</FieldLabel><Input id="inbox-reply-name" value={name} maxLength={80} className="min-h-11" onChange={(event) => setName(event.target.value)} /></Field>
      <Field><FieldLabel htmlFor="inbox-reply-text">{t("replyText")}</FieldLabel><Textarea id="inbox-reply-text" value={template} maxLength={5000} rows={4} className="min-h-24" onChange={(event) => setTemplate(event.target.value)} />
        <p className="text-xs text-muted-foreground">{t("replyHint")}</p></Field>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </div> : filling ? <div className="space-y-3 px-1">
      {filling.variables.map((key) => <Field key={key}><FieldLabel htmlFor={`inbox-var-${key}`}>{key}</FieldLabel><Input id={`inbox-var-${key}`} value={values[key] ?? ""} maxLength={200} className="min-h-11" onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))} /></Field>)}
      <p className="whitespace-pre-wrap rounded-xl bg-muted px-3 py-2.5 text-sm">{fill(filling.template, Object.fromEntries(filling.variables.map((key) => [key, values[key] || `{{${key}}}`])))}</p>
    </div> : <>
      {failed && <p className="px-2 text-sm text-destructive" role="alert">{t("failed")}</p>}
      {replies === null && !failed && <div className="space-y-2 px-2" role="status" aria-label={t("loading")}><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>}
      {replies && <ul className={card}>
        {replies.map((reply) => <li key={reply.id} className="flex items-center gap-1 pe-2" data-testid="saved-reply">
          <button type="button" className="min-h-14 min-w-0 flex-1 px-4 py-2 text-start focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none" onClick={() => choose(reply)}>
            <span className="block truncate text-[15px] font-semibold">{reply.name}</span><span className="block truncate text-xs text-muted-foreground">{reply.template}</span></button>
          <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={t("editNamed", { name: reply.name })} onClick={() => edit(reply)}><Pencil aria-hidden="true" /></Button>
        </li>)}
        <li><button type="button" className={newRow} onClick={() => edit("new")}>
          <Plus aria-hidden="true" className="size-4" />{t("newReply")}</button></li>
      </ul>}
    </>}
  </ResponsivePanel>;
}

/** The round "+" beside the reply box. */
export function TeamMenu({ onSaved, onNote, onLabels }: { /** Left out for someone who may not use saved replies. */ onSaved?: () => void; onNote: () => void; onLabels: () => void }) {
  const t = useTranslations("SocialInbox.team");
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild><Button type="button" variant="outline" size="icon" className="size-11 shrink-0 rounded-full shadow-soft" aria-label={t("menu")} data-testid="team-menu"><Plus aria-hidden="true" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="start" side="top" className="w-56" sheetTitle={t("menu")}>
      {onSaved && <DropdownMenuItem className="min-h-11" onSelect={onSaved}><MessageSquareText aria-hidden="true" />{t("savedReply")}</DropdownMenuItem>}
      <DropdownMenuItem className="min-h-11" onSelect={onNote}><StickyNote aria-hidden="true" />{t("noteForTeam")}</DropdownMenuItem>
      <DropdownMenuItem className="min-h-11" onSelect={onLabels}><Tag aria-hidden="true" />{t("labels")}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
