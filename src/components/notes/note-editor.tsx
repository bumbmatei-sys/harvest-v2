/** Harvest-owned composition of the Docs editor surface (the one editor: toolbar, phone keyboard row, insert drawer, Markdown shortcuts) with shadcn parts and the phone sheet; no new kit code. Notes: docs/ui-sources.md. */
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, Ellipsis, Folder, Pin, PinOff, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocEditorSurface, type SurfaceHandle } from "@/components/docs/doc-editor-surface";
import { slashItems } from "@/components/docs/editor/slash-items";
import { PinButton } from "@/components/personal/pin-button";
import { PhoneSheet, PhoneSheetCheck, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { noteDraftKey } from "@/lib/note-draft";
import { docToNote, noteBodyLimit, notePasteHtml, noteToDoc } from "@/lib/note-markdown";
import type { DocContent } from "@/lib/docs";

/** The slash and insert items Markdown can keep; everything else is left out. */
const offered = new Set(["paragraph", "h1", "h2", "h3", "h4", "bulleted", "numbered", "checklist", "codeBlock", "quote", "divider", "bold", "italic", "underline", "strike", "inlineCode", "clear"]);
const excluded = slashItems.map((item) => item.id).filter((id) => !offered.has(id));

export type EditableNote = { id: string; title: string; body: string; pinned: boolean; folderId: string | null; version: number };
type Status = "idle" | "saving" | "saved" | "failed" | "stale" | "tooLong" | "noFiles";

export function NoteEditor({ note, folders }: { note: EditableNote | null; folders: { id: string; name: string }[] }) {
  const t = useTranslations("MyNotes.editor"), shell = useTranslations("ComponentsAppShell"), router = useRouter();
  const [title, setTitle] = useState(note?.title ?? ""), [pinned, setPinned] = useState(note?.pinned ?? false), [folderId, setFolderId] = useState(note?.folderId ?? null);
  const [status, setStatus] = useState<Status>("idle"), [more, setMore] = useState(false), [savedId, setSavedId] = useState(note?.id ?? null);
  // Text handed over by another screen ("Open full editor") is read once, from this tab only.
  const [content, setContent] = useState<DocContent | null>(() => (note ? noteToDoc(note.body) : null));
  const surface = useRef<SurfaceHandle | null>(null);
  const data = useRef({ id: note?.id ?? null, version: note?.version ?? 0, title: note?.title ?? "", body: note?.body ?? "", pinned: note?.pinned ?? false, folderId: note?.folderId ?? null });
  const dirty = useRef(false), timer = useRef<number | undefined>(undefined), running = useRef<Promise<boolean> | null>(null), removed = useRef(false);
  const read = useRef<(() => DocContent) | null>(null);

  const write = useCallback(async (body: Record<string, unknown>) => fetch("/api/account/notes", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body), keepalive: JSON.stringify(body).length < 60_000 }).catch(() => null), []);
  /** Saves what changed, one request at a time; true when nothing is left unsaved. */
  const flush = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timer.current);
    if (running.current) await running.current;
    // The last saved text is the original, so blocks nobody touched keep it exactly.
    if (read.current) { data.current.body = docToNote(read.current(), data.current.body); read.current = null; }
    const now = data.current;
    if (!dirty.current || removed.current || (!now.id && !now.title.trim() && !now.body)) return true;
    if (now.body.length > noteBodyLimit) { setStatus("tooLong"); return false; }
    dirty.current = false; setStatus("saving");
    const send = (async () => {
      const fields = { title: now.title, body: now.body, pinned: now.pinned, folderId: now.folderId };
      const response = await write(now.id ? { action: "save", id: now.id, version: now.version, ...fields } : { action: "note", ...fields });
      if (!response?.ok) { dirty.current = true; setStatus(response?.status === 409 ? "stale" : "failed"); return false; }
      const row = (await response.json()) as { id: string; version: number };
      if (!data.current.id) { data.current.id = row.id; setSavedId(row.id); window.history.replaceState(null, "", `/account/notes/${row.id}`); }
      data.current.version = row.version; setStatus(dirty.current ? "saving" : "saved");
      return true;
    })();
    running.current = send;
    const ok = await send;
    running.current = null;
    return ok;
  }, [write]);
  const changed = useCallback(() => {
    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 800);
  }, [flush]);

  useEffect(() => {
    if (note) return;
    const text = window.sessionStorage.getItem(noteDraftKey) ?? "";
    window.sessionStorage.removeItem(noteDraftKey);
    const start = window.setTimeout(() => { setContent(noteToDoc(text)); if (text.trim()) { data.current.body = text; changed(); } }, 0);
    return () => window.clearTimeout(start);
  }, [note, changed]);
  // Leaving the tab or the page saves first.
  useEffect(() => {
    const leave = () => { if (document.visibilityState === "hidden") void flush(); };
    document.addEventListener("visibilitychange", leave);
    return () => { document.removeEventListener("visibilitychange", leave); void flush(); };
  }, [flush]);

  /** After a conflict nothing is thrown away: this text becomes a second note and the other one stays as it is. */
  async function keepBoth() {
    const now = data.current;
    const response = await write({ action: "note", title: now.title, body: now.body, pinned: now.pinned, folderId: now.folderId });
    if (!response?.ok) return t("copyFailed");
    const row = (await response.json()) as { id: string };
    dirty.current = false; removed.current = true;
    router.push(`/account/notes/${row.id}`); router.refresh();
  }
  async function back() { if (await flush()) { router.push("/account/notes"); router.refresh(); } }
  async function remove() {
    window.clearTimeout(timer.current); removed.current = true;
    if (running.current) await running.current;
    const now = data.current;
    if (now.id) {
      const response = await write({ action: "delete", id: now.id, version: now.version });
      if (!response?.ok) { removed.current = false; return t("deleteFailed"); }
    }
    router.push("/account/notes"); router.refresh();
  }
  const set = (change: { pinned?: boolean; folderId?: string | null }) => { Object.assign(data.current, change); if (change.pinned !== undefined) setPinned(change.pinned); if (change.folderId !== undefined) setFolderId(change.folderId); changed(); setMore(false); };

  return <div className="flex h-[calc(100dvh-env(safe-area-inset-bottom))] min-h-0 flex-col max-lg:-mx-4 lg:h-[calc(100dvh-8rem)]" data-note-editor="">
    <div className="flex items-center gap-2 px-3 pt-2">
      <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={t("back")} onClick={() => void back()}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></Button>
      <p role="status" className="min-w-0 flex-1 truncate text-center text-xs text-muted-foreground" data-note-status={status}>{status === "idle" ? "" : t(`status.${status}`)}</p>
      {status === "failed" && <Button type="button" variant="outline" className="h-11" onClick={() => { dirty.current = true; void flush(); }}>{t("retry")}</Button>}
            <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={t("more")} onClick={() => setMore(true)}><Ellipsis aria-hidden="true" className="size-5" /></Button>
    </div>
    {status === "stale" && <div role="alert" className="flex flex-col gap-2 px-4 pt-2" data-note-conflict="">
      <p className="text-sm">{t("conflict")}</p>
      <div className="flex flex-wrap gap-2">
        <ConfirmDialog trigger={<Button type="button" className="h-11">{t("keepBoth")}</Button>} title={t("keepBothTitle")} description={t("keepBothDescription")} confirmLabel={t("keepBoth")} cancelLabel={t("cancel")} onConfirm={keepBoth} />
        <Button type="button" variant="outline" className="h-11" onClick={() => { dirty.current = false; removed.current = true; window.location.reload(); }}>{t("useOther")}</Button>
      </div>
    </div>}
    {content && <DocEditorSurface content={content} readOnly={false} showToolbar basic pasteHtml={notePasteHtml} onPasteFiles={() => setStatus("noFiles")} handleRef={surface} label={t("body")} mentions={false} slashExclude={excluded}
      mentionSource={async () => []} onNewPage={() => {}} onInsert={() => {}} onOutline={() => {}} onStats={() => {}}
      onChange={(reader) => { read.current = reader; changed(); }} bodyClassName="mx-auto w-full max-w-3xl px-4 pb-24"
      header={<input aria-label={t("title")} placeholder={t("titlePlaceholder")} maxLength={300} value={title} autoComplete="off"
        onChange={(event) => { setTitle(event.target.value); data.current.title = event.target.value; changed(); }}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); surface.current?.focusStart(); } }}
        className="mt-3 min-h-11 w-full bg-transparent text-2xl font-semibold tracking-tight outline-none placeholder:text-muted-foreground" />} />}
    <PhoneSheet open={more} onOpenChange={setMore}>
      {more && <PhoneSheetContent title={t("noteActions")} closeLabel={shell("phoneBack")} className="max-h-[92dvh]" data-note-actions="">
        <div className="flex flex-col gap-1 pb-2">
          <button type="button" className={phoneSheetOption} onClick={() => set({ pinned: !pinned })}>{pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}{pinned ? t("unpin") : t("pin")}</button>
          {folders.length > 0 && <>
            <p className="pt-2 text-xs font-medium text-muted-foreground">{t("folder")}</p>
            {[{ id: null, name: t("noFolder") }, ...folders].map((folder) => <button key={folder.id ?? "none"} type="button" aria-pressed={folderId === folder.id} className={phoneSheetOption} onClick={() => set({ folderId: folder.id })}>
              <Folder aria-hidden="true" />{folder.name}<PhoneSheetCheck show={folderId === folder.id} /></button>)}
          </>}
          {savedId && <PinButton itemType="note" itemId={savedId} />}
          <ConfirmDialog trigger={<Button type="button" variant="ghost" className="h-12 w-full gap-2 rounded-[13px] text-sm font-semibold text-destructive"><Trash2 aria-hidden="true" />{t("delete")}</Button>}
            title={t("deleteTitle")} description={t("deleteDescription")} confirmLabel={t("delete")} cancelLabel={t("cancel")} onConfirm={remove} />
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>
  </div>;
}
