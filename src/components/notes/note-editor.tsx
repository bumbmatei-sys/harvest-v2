/** Harvest-owned composition of the Docs editor surface (the one editor: toolbar, phone keyboard row, insert drawer, Markdown shortcuts) with shadcn parts and the phone sheet; no new kit code. Notes: docs/ui-sources.md. */
"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, CalendarDays, Ellipsis, Folder, Pin, PinOff, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DocEditorSurface, type SurfaceHandle } from "@/components/docs/doc-editor-surface";
import { slashItems } from "@/components/docs/editor/slash-items";
import { PinButton } from "@/components/personal/pin-button";
import { reserveKeepalive } from "@/lib/keepalive";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useSignedInAgain } from "@/hooks/use-signed-in-again";
import { SignInAgainLine } from "@/components/sign-in-again";
import { heldFetch, pageHeaders } from "@/lib/session-held";
import { requestError } from "@/i18n/errors";
import { PhoneSheet, PhoneSheetCheck, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { noteDraftKey } from "@/lib/note-draft";
import { noteSavedEvent, type SavedNote } from "@/lib/note-rows";
import { docToNote, noteBodyLimit, notePasteHtml, noteToDoc } from "@/lib/note-markdown";
import type { DocContent } from "@/lib/docs";
import { goUp } from "@/lib/go-up";

/** The slash and insert items Markdown can keep; everything else is left out. */
const offered = new Set(["paragraph", "h1", "h2", "h3", "h4", "bulleted", "numbered", "checklist", "codeBlock", "quote", "divider", "bold", "italic", "underline", "strike", "inlineCode", "clear"]);
const excluded = slashItems.map((item) => item.id).filter((id) => !offered.has(id));

export type EditableNote = { id: string; title: string; body: string; pinned: boolean; folderId: string | null; version: number };
/** A request with no answer by then counts as failed, so autosave never waits for ever. */
const answerWithin = 20_000;
type Status = "idle" | "unsaved" | "saving" | "saved" | "failed" | "stale" | "tooLong";
type Fields = { title: string; body: string; pinned: boolean; folderId: string | null };
const matches = (row: Fields, sent: Fields) => row.title === sent.title && row.body === sent.body && row.pinned === sent.pinned && row.folderId === sent.folderId;

export function NoteEditor({ note, folders, source = null }: { note: EditableNote | null; folders: { id: string; name: string }[];
  /** The event this note is about, shown as a link back; a new note keeps it (and starts with its name). */ source?: { id: string; title: string; href: string } | null }) {
  const t = useTranslations("MyNotes.editor"), shell = useTranslations("ComponentsAppShell"), router = useRouter();
  const [title, setTitle] = useState(note?.title ?? source?.title ?? ""), [pinned, setPinned] = useState(note?.pinned ?? false), [folderId, setFolderId] = useState(note?.folderId ?? null);
  const [status, setStatus] = useState<Status>("idle"), [more, setMore] = useState(false), [savedId, setSavedId] = useState(note?.id ?? null);
  // Text handed over by another screen ("Open full editor") is read once, from this tab only.
  const [content, setContent] = useState<DocContent | null>(() => (note ? noteToDoc(note.body) : null));
  const [unsaved, setUnsaved] = useState(false), [noFiles, setNoFiles] = useState(false);
  // Why a save was refused, when the server said: shown under "Not saved".
  const [why, setWhy] = useState("");
  const surface = useRef<SurfaceHandle | null>(null);
  const data = useRef({ id: note?.id ?? null, version: note?.version ?? 0, title: note?.title ?? source?.title ?? "", body: note?.body ?? "", pinned: note?.pinned ?? false, folderId: note?.folderId ?? null });
  const dirty = useRef(false), timer = useRef<number | undefined>(undefined), longest = useRef<number | undefined>(undefined), running = useRef<Promise<boolean> | null>(null), removed = useRef(false), conflicted = useRef(false);
  const read = useRef<(() => DocContent) | null>(null);
  // A new note's ID is chosen here, so a lost answer cannot make a second note; a lost save is recognised by what was sent.
  const chosen = useRef<string | null>(null), copy = useRef<string | null>(null), unconfirmed = useRef<Fields | null>(null);
  // False once this editor is left: its last save must not rename the address of the screen that came after.
  const alive = useRef(true);
  const [menuDelete, setMenuDelete] = useState(false), menuButton = useRef<HTMLButtonElement>(null);

  const write = useCallback(async (fields: Record<string, unknown>) => {
    const body = JSON.stringify(fields), release = reserveKeepalive(body);
    try {
      // The note saves by itself, so a lost session only shows the line. It carries the page's person: nobody else's notes ever receive it.
      return (await heldFetch("/api/account/notes", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body, keepalive: !!release, signal: AbortSignal.timeout(answerWithin) }, true)).response;
    } catch { return null; } finally { release?.(); }
  }, []);
  const take = useCallback(() => { if (read.current) { data.current.body = docToNote(read.current(), data.current.body); read.current = null; } }, []);
  /** One request; "stale" only when the note really holds something else. Throws when the answer never arrives. */
  const save = useCallback(async (fields: Fields): Promise<"saved" | "failed" | "stale"> => {
    const now = data.current;
    chosen.current ??= crypto.randomUUID();
    const response = await write(now.id ? { action: "save", id: now.id, version: now.version, ...fields } : { action: "note", id: chosen.current, ...fields, ...(source ? { source: { kind: "event", id: source.id } } : {}) });
    let row: (Fields & { id: string; version: number }) | undefined;
    if (response?.ok) row = await response.json();
    else if (response?.status === 409 && now.id) {
      const list = await fetch("/api/account/notes", { headers: { Accept: "application/json", ...pageHeaders() }, signal: AbortSignal.timeout(answerWithin) });
      if (!list.ok) return "failed";
      row = ((await list.json()) as { notes: (Fields & { id: string; version: number })[] }).notes.find((item) => item.id === now.id);
      if (!row || !(matches(row, fields) || (unconfirmed.current && matches(row, unconfirmed.current)))) return "stale";
    } else {
      setWhy(response?.status === 429 ? requestError(((await response.json().catch(() => ({}))) as { error?: string }).error) : "");
      return "failed";
    }
    if (!row) return "failed";
    if (!data.current.id) { data.current.id = row.id; setSavedId(row.id); if (alive.current) window.history.replaceState(window.history.state, "", `/account/notes/${row.id}`); }
    data.current.version = row.version;
    window.dispatchEvent(new CustomEvent<SavedNote>(noteSavedEvent, { detail: { id: row.id, title: fields.title, body: fields.body, pinned: fields.pinned, folderId: fields.folderId, open: alive.current } }));
    // An earlier send got there first: what changed since still has to go.
    if (!matches(row, fields)) dirty.current = true;
    return "saved";
  }, [write, source]);
  /** Saves what changed, one request at a time; true when nothing is left unsaved. */
  const flush = useCallback(async function run(): Promise<boolean> {
    window.clearTimeout(timer.current); window.clearTimeout(longest.current); longest.current = undefined;
    while (running.current) await running.current;
    take();
    const now = data.current;
    if (removed.current || conflicted.current) return !dirty.current;
    if (!dirty.current || (!now.id && !now.title.trim() && !now.body)) { setUnsaved(false); return true; }
    if (now.body.length > noteBodyLimit) { setStatus("tooLong"); return false; }
    dirty.current = false; setStatus("saving");
    const fields = { title: now.title, body: now.body, pinned: now.pinned, folderId: now.folderId };
    const send = (async () => {
      let result: "saved" | "failed" | "stale" = "failed";
      try { result = await save(fields); } catch { /* the connection went while reading the answer */ }
      if (result === "saved") { unconfirmed.current = null; return true; }
      dirty.current = true; unconfirmed.current = fields;
      conflicted.current = result === "stale"; setStatus(result);
      return false;
    })();
    running.current = send;
    let ok = false;
    try { ok = await send; } finally { running.current = null; }
    if (!ok) return false;
    if (dirty.current) return run();
    setStatus("saved"); setUnsaved(false);
    return true;
  }, [save, take]);
  const changed = useCallback(() => {
    dirty.current = true; setUnsaved(true); setNoFiles(false);
    if (conflicted.current) return;
    setStatus((current) => (current === "saving" ? current : "unsaved"));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 800);
    // Typing without a pause is still saved every few seconds.
    longest.current ??= window.setTimeout(() => void flush(), 4000);
  }, [flush]);
  useSignedInAgain(() => { if (dirty.current) void flush(); });
  // Until the screen is live, the server's title field takes no typing: it would land in front of the old title.
  const [ready, setReady] = useState(false);
  useEffect(() => { const start = window.setTimeout(() => setReady(true)); return () => window.clearTimeout(start); }, []);
  // The title is as tall as its text (older iPhones have no `field-sizing`).
  const heading = useRef<HTMLTextAreaElement | null>(null);
  const fit = useCallback((element: HTMLTextAreaElement | null) => {
    heading.current = element;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, []);
  useLayoutEffect(() => { fit(heading.current); }, [title, fit]);
  useEffect(() => {
    const again = () => fit(heading.current);
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, [fit]);
  const { destination, setDestination, leave } = useUnsavedChangesGuard(unsaved);
  // Leaving within the app: save first, and ask only when that is not possible. Once for each destination (`leave` is new on every render).
  const goOn = useRef(leave);
  useEffect(() => { goOn.current = leave; });
  useEffect(() => { if (destination) void flush().then((ok) => { if (ok) goOn.current(); }); }, [destination, flush]);

  useEffect(() => {
    if (note) return;
    const start = window.setTimeout(() => {
      const text = window.sessionStorage.getItem(noteDraftKey) ?? "";
      setContent(noteToDoc(text));
      if (text.trim()) { data.current.body = text; changed(); }
      window.sessionStorage.removeItem(noteDraftKey);
    }, 0);
    return () => window.clearTimeout(start);
  }, [note, changed]);
  // Leaving the tab or the page saves first.
  useEffect(() => {
    alive.current = true;
    const hide = () => { if (document.visibilityState === "hidden") void flush(); };
    document.addEventListener("visibilitychange", hide);
    return () => { alive.current = false; document.removeEventListener("visibilitychange", hide); void flush(); };
  }, [flush]);

  // Making a folder reads the page again, which puts a just-created note's address back to /new: name the note again.
  useEffect(() => {
    if (data.current.id && window.location.pathname.endsWith("/new")) window.history.replaceState(window.history.state, "", `/account/notes/${data.current.id}`);
  }, [folders]);

  /** After a conflict nothing is thrown away: this text becomes a second note and the other one stays as it is. */
  async function keepBoth() {
    take();
    const now = data.current;
    copy.current ??= crypto.randomUUID();
    const fields = { title: now.title, body: now.body, pinned: now.pinned, folderId: now.folderId };
    let response = await write({ action: "note", id: copy.current, ...fields });
    let row = response?.ok ? ((await response.json().catch(() => null)) as (Fields & { id: string; version: number }) | null) : null;
    // A first try whose answer was lost made the copy already, with older words: it takes these.
    if (row && !matches(row, fields)) {
      response = await write({ action: "save", id: row.id, version: row.version, ...fields });
      if (!response?.ok) row = null;
    }
    if (!row) return t("copyFailed");
    dirty.current = false; removed.current = true; setUnsaved(false);
    router.replace(`/account/notes/${row.id}`); router.refresh();
  }
  async function back() { if (await flush()) { goUp(router, "/account/notes", { saved: true }); router.refresh(); } }
  async function remove() {
    window.clearTimeout(timer.current); window.clearTimeout(longest.current); removed.current = true;
    while (running.current) await running.current;
    const now = data.current;
    if (now.id) {
      const response = await write({ action: "delete", id: now.id, version: now.version });
      if (!response?.ok) { removed.current = false; return t("deleteFailed"); }
    }
    dirty.current = false; setUnsaved(false);
    router.push("/account/notes"); router.refresh();
  }
  const set = (change: { pinned?: boolean; folderId?: string | null }) => { Object.assign(data.current, change); if (change.pinned !== undefined) setPinned(change.pinned); if (change.folderId !== undefined) setFolderId(change.folderId); changed(); setMore(false); };

  return <div className="flex h-[calc(100dvh-env(safe-area-inset-bottom))] min-h-0 flex-col max-lg:-mx-4 lg:h-full lg:[&_[data-docs-toolbar-bar]]:mx-3 lg:[&_[data-docs-toolbar-bar]]:rounded-xl lg:[&_[data-docs-toolbar-bar]]:border lg:[&_[data-docs-toolbar-bar]]:shadow-soft" data-note-editor="">
    <SignInAgainLine />
    <div className="flex items-center gap-2 px-3 pt-2 lg:pt-0">
      <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full lg:hidden" aria-label={t("back")} onClick={() => void back()}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></Button>
      <p role="status" className="min-w-0 flex-1 truncate text-center text-xs text-muted-foreground lg:text-end" data-note-status={status}>{noFiles ? t("status.noFiles") : status === "idle" ? "" : t(`status.${status}`)}</p>
      {status === "failed" && <Button type="button" variant="outline" className="h-11" onClick={() => { dirty.current = true; void flush(); }}>{t("retry")}</Button>}
            <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full lg:hidden" aria-label={t("more")} onClick={() => setMore(true)}><Ellipsis aria-hidden="true" className="size-5" /></Button>
      {/* Desktop: the same actions in a small menu. */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button ref={menuButton} type="button" variant="ghost" size="icon" className="size-11 rounded-full max-lg:hidden" aria-label={t("more")}><Ellipsis aria-hidden="true" className="size-5" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          <DropdownMenuItem className="min-h-11" onSelect={() => set({ pinned: !pinned })}>{pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}{pinned ? t("unpin") : t("pin")}</DropdownMenuItem>
          {folders.length > 0 && <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t("folder")}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={folderId ?? ""} onValueChange={(value) => set({ folderId: value || null })}>
              {[{ id: null, name: t("noFolder") }, ...folders].map((folder) => <DropdownMenuRadioItem key={folder.id ?? "none"} value={folder.id ?? ""} className="min-h-11">{folder.name}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </>}
          {savedId && <><DropdownMenuSeparator /><PinButton menu itemType="note" itemId={savedId} /></>}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" className="min-h-11" onSelect={() => setMenuDelete(true)}><Trash2 aria-hidden="true" />{t("delete")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog open={menuDelete} onOpenChange={setMenuDelete} returnFocusRef={menuButton} title={t("deleteTitle")} description={t("deleteDescription")} confirmLabel={t("delete")} cancelLabel={t("cancel")} onConfirm={remove} />
    </div>
    {status === "failed" && why && <p role="alert" className="px-4 pt-2 text-center text-sm" data-note-why="">{why}</p>}
    {status === "stale" && <div role="alert" className="flex flex-col gap-2 px-4 pt-2" data-note-conflict="">
      <p className="text-sm">{t("conflict")}</p>
      <div className="flex flex-wrap gap-2">
        <ConfirmDialog trigger={<Button type="button" className="h-11">{t("keepBoth")}</Button>} title={t("keepBothTitle")} description={t("keepBothDescription")} confirmLabel={t("keepBoth")} cancelLabel={t("cancel")} onConfirm={keepBoth} />
        <Button type="button" variant="outline" className="h-11" onClick={() => { removed.current = true; setUnsaved(false); window.setTimeout(() => window.location.reload()); }}>{t("useOther")}</Button>
      </div>
    </div>}
    {source && <p className="mx-auto w-full max-w-3xl px-4 sm:ps-14"><Link href={source.href} prefetch={false} data-note-source="" className="inline-flex min-h-11 max-w-full items-center gap-2 text-sm font-medium underline-offset-4 hover:underline">
      <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><span className="truncate">{source.title}</span></Link></p>}
    {content && <DocEditorSurface content={content} readOnly={false} showToolbar basic pasteHtml={notePasteHtml} onPasteFiles={() => setNoFiles(true)} handleRef={surface} label={t("body")} mentions={false} slashExclude={excluded}
      mentionSource={async () => []} onNewPage={() => {}} onInsert={() => {}} onOutline={() => {}} onStats={() => {}}
      onChange={(reader) => { read.current = reader; changed(); }} bodyClassName="mx-auto w-full max-w-3xl px-4 pb-24"
      header={<textarea ref={fit} readOnly={!ready} rows={1} aria-label={t("title")} placeholder={t("titlePlaceholder")} maxLength={300} value={title} autoComplete="off"
        onChange={(event) => { const next = event.target.value.replace(/\n/g, " "); setTitle(next); data.current.title = next; changed(); }}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); surface.current?.focusStart(); } }}
        className="mt-3 min-h-11 w-full resize-none sm:ps-10 lg:text-3xl overflow-hidden bg-transparent py-1.5 text-2xl font-semibold tracking-tight break-words outline-none placeholder:text-muted-foreground" />} />}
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
    <ConfirmDialog tone="neutral" open={destination !== null && status !== "saving"} onOpenChange={(open) => { if (!open) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
  </div>;
}
