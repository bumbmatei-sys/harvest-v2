/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/mail/components/mail.tsx (three panes, one pane at a time on phones); code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { useThreadAddress } from "@/hooks/use-thread-address";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MailOpen, CircleCheck, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMoment } from "@/components/reader-zone";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useSidebar } from "@/components/ui/sidebar";
import { useContextualSidebar } from "@/components/editor/editor-context";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { InboxFrame, useCollapsibleList } from "@/components/inbox/inbox-frame";
import { MailComposer, type ComposeSeed } from "@/components/office/mail/mail-composer";
import { MailFolders, type FolderView, type Place } from "@/components/office/mail/mail-folders";
import { emptyView, MailList, type ListView } from "@/components/office/mail/mail-list";
import { MailThread } from "@/components/office/mail/mail-thread";
import { PhoneMailList } from "@/components/office/mail/phone-mail-list";
import { notify } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { publishDockAction } from "@/components/phone-nav/dock-action";
import { publishTitleAction } from "@/components/phone-nav/title-action";
import type { PhonePage } from "@/components/phone-nav/phone-header";
import Link from "next/link";
import { displayName, parseSender, shortDate } from "@/lib/office/mail-people";
import { previewText } from "@/lib/office/mail-text";
import { useIsMobile } from "@/hooks/use-mobile";
import { contextExit } from "@/lib/navigation";
import { forwardSubject, OfficeApiError, replyRecipients, replySubject, undoMilliseconds, type ComposeMode, type Sent, type ThreadDetail, type Message, type Draft, type Flags, type Folder, type ListFilter, type MailApi, type Marker, type OfficeConnection, type ThreadSummary } from "@/lib/office/mail";

const dedupe = <T extends { ref: string }>(current: T[], more: T[]) => { const seen = new Set(current.map((item) => item.ref)); return [...current, ...more.filter((item) => !seen.has(item.ref))]; };

/**
 * The connected mailbox: folders (the shell's contextual sidebar), the message list and the open thread or draft, in the shared inbox frame. Everything is
 * fetched live for this one connection and held in memory only; the component is keyed by connection id, so a different or reconnected mailbox starts clean.
 */
export function MailWorkspace({ tenantId, api, connection, disconnect, onReconnect }: {
  tenantId: string; api: MailApi; connection: OfficeConnection; disconnect: React.ReactNode; onReconnect: () => void;
}) {
  const moment = useMoment();
  const t = useTranslations("OfficeMail"), nav = useTranslations("ComponentsAppShell");
  const { setOpenMobile } = useSidebar();
  const exit = contextExit(tenantId, "mail");
  const { hosted, slot } = useContextualSidebar(exit ? { title: t("title"), back: { href: exit.href, label: nav(exit.label) }, label: t("sidebarLabel") } : null);
  const { listOpen, toggleList, toggleRef } = useCollapsibleList();
  const small = useIsMobile();
  const params = useSearchParams();
  const threadRef = params.get("thread"), folderParam = params.get("folder"), drafts = params.get("view") === "drafts";
  const draftsAvailable = connection.capabilities.drafts === "available" && connection.capabilities.createDraft === "available";
  const canReply = draftsAvailable;

  const [folders, setFolders] = useState<FolderView>({ status: "loading", items: [] });
  const [threads, setThreads] = useState<ListView<ThreadSummary>>(emptyView), [draftList, setDraftList] = useState<ListView<Draft>>(emptyView);
  const [search, setSearch] = useState(""), [paneOpen, setPaneOpen] = useState(false), [filter, setFilter] = useState<ListFilter>("all");
  const asked = useMemo(() => ({ ...(filter === "unread" && { unread: true }), ...(filter === "starred" && { starred: true }), ...(filter === "files" && { files: true }) }), [filter]);
  const [composer, setComposer] = useState<(ComposeSeed & { key: number }) | null>(null), [pending, setPending] = useState<(() => void) | null>(null);
  // The phone and desktop layouts are different trees. The composer is drawn into one element of its own that either layout takes in, so crossing
  // 1024px (a tablet turning, a window narrowing) changes its shape at once and keeps everything typed.
  const mobile = small;
  const [composerHost] = useState(() => {
    if (typeof document === "undefined") return null;
    const node = document.createElement("div");
    node.className = "flex min-h-0 flex-1 flex-col";
    return node;
  });
  const dirty = useRef(false), keyCounter = useRef(0), run = useRef(0), abort = useRef<AbortController | null>(null);
  const markerRevision = useRef(0);
  const savedMarkers = useRef(new Map<string, { revision: number; marker: Marker }>());
  const reconcileMarkers = useCallback((items: ThreadSummary[], startRevision: number) => items.map((item) => {
    const saved = savedMarkers.current.get(item.ref);
    return saved && saved.revision > startRevision ? { ...item, marker: saved.marker } : item;
  }), []);

  const go = useThreadAddress("thread");

  const loadFolders = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await api.folders(connection.id, signal);
      if (result.state === "reconnect_needed") return onReconnect();
      setFolders(result.state === "available" ? { status: "ready", items: result.data.items, account: result.data.account, draftCount: result.data.draftCount } : { status: "error", items: [] });
    } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setFolders({ status: "error", items: [] }); }
  }, [api, connection.id, onReconnect]);
  useEffect(() => { const controller = new AbortController(); void Promise.resolve().then(() => loadFolders(controller.signal)); return () => controller.abort(); }, [loadFolders]);

  // The folder shown: the URL's, else the mailbox's Inbox, else the first folder; with no folder list the mailbox's default view.
  const folderRef = useMemo(() => {
    if (folders.status === "loading") return undefined;
    if (folderParam) return folderParam;
    return (folders.items.find((folder) => folder.ref.toLowerCase() === "inbox") ?? folders.items[0])?.ref ?? null;
  }, [folders, folderParam]);
  const place: Place = drafts && draftsAvailable ? { kind: "drafts" } : { kind: "folder", ref: folderRef ?? null };
  const mode = place.kind === "drafts" ? "drafts" : "threads";
  const folderName = place.kind === "drafts" ? t("folder.drafts") : (folders.items.find((folder) => folder.ref === place.ref)?.name || t("title"));

  const fail = (error: unknown): ListView<never> => ({ ...emptyView(), status: error instanceof OfficeApiError && error.unavailable ? "unavailable" : "error" });
  const loadFirst = useCallback(async () => {
    if (folderRef === undefined) return;
    const mine = ++run.current, startRevision = markerRevision.current;
    abort.current?.abort();
    const controller = abort.current = new AbortController();
    try {
      if (mode === "drafts") {
        const result = await api.drafts(connection.id, undefined, controller.signal);
        if (mine !== run.current) return;
        if (result.state === "reconnect_needed") return onReconnect();
        setDraftList(result.state === "available" ? { status: "ready", items: result.data.items, nextCursor: result.data.nextCursor ?? null, more: "idle", partial: !!result.data.partial } : { ...emptyView(), status: result.state === "temporarily_unavailable" ? "error" : "unavailable" });
      } else {
        const result = await api.threads(connection.id, { ...(folderRef ? { folderRef } : {}), ...(search ? { search } : {}), ...asked }, controller.signal);
        if (mine !== run.current) return;
        if (result.state === "reconnect_needed") return onReconnect();
        setThreads(result.state === "available" ? { status: "ready", items: reconcileMarkers(result.data.items, startRevision), nextCursor: result.data.nextCursor ?? null, more: "idle", partial: !!result.data.partial } : { ...emptyView(), status: result.state === "temporarily_unavailable" ? "error" : "unavailable" });
      }
    } catch (error) {
      if (controller.signal.aborted || mine !== run.current) return;
      (mode === "drafts" ? setDraftList : setThreads)(fail(error) as never);
    }
  }, [api, connection.id, folderRef, mode, search, asked, onReconnect, reconcileMarkers]);
  useEffect(() => { void Promise.resolve().then(loadFirst); return () => abort.current?.abort(); }, [loadFirst]);

  const markMore = (value: "idle" | "loading" | "error") => { if (mode === "drafts") setDraftList((current) => ({ ...current, more: value })); else setThreads((current) => ({ ...current, more: value })); };
  async function loadMore() {
    const view = mode === "drafts" ? draftList : threads;
    if (!view.nextCursor || view.more === "loading") return;
    const cursor = view.nextCursor, mine = run.current, startRevision = markerRevision.current;
    markMore("loading");
    try {
      if (mode === "drafts") {
        const result = await api.drafts(connection.id, cursor);
        if (mine !== run.current) return;
        if (result.state !== "available") return setDraftList((current) => ({ ...current, more: "error" }));
        setDraftList((current) => ({ ...current, items: dedupe(current.items, result.data.items), nextCursor: result.data.nextCursor ?? null, more: "idle" }));
      } else {
        const result = await api.threads(connection.id, { cursor, ...(folderRef ? { folderRef } : {}), ...(search ? { search } : {}), ...asked });
        if (mine !== run.current) return;
        if (result.state !== "available") return setThreads((current) => ({ ...current, more: "error" }));
        setThreads((current) => ({ ...current, items: dedupe(current.items, reconcileMarkers(result.data.items, startRevision)), nextCursor: result.data.nextCursor ?? null, partial: current.partial || !!result.data.partial, more: "idle" }));
      }
    } catch { if (mine === run.current) markMore("error"); }
  }

  // Leaving an unsaved composer asks first; every path that replaces the right pane goes through here.
  const guard = useCallback((action: () => void) => { if (composer && dirty.current) setPending(() => action); else action(); }, [composer]);
  const closeComposer = useCallback(() => { dirty.current = false; setComposer(null); }, []);
  // The open conversation stays underneath, so closing the composer returns to it.
  const openComposer = (seed: ComposeSeed) => guard(() => { dirty.current = false; setComposer({ ...seed, key: ++keyCounter.current }); });
  // "Draft saved" stands above the content for a few seconds, with its own close button.
  const [kept, setKept] = useState(false);
  useEffect(() => { if (!kept) return; const timer = setTimeout(() => setKept(false), 5000); return () => clearTimeout(timer); }, [kept]);
  // Moves after sending or saving, so the open conversation reads its messages and drafts again.
  const [revision, setRevision] = useState(0);
  const delivery = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(delivery.current), []);
  const selectThread = (ref: string) => guard(() => { closeComposer(); go({ thread: ref }); });
  const selectDraft = (ref: string) => guard(() => { dirty.current = false; setComposer({ draftRef: ref, key: ++keyCounter.current }); go({ thread: null }); });
  const choosePlace = (next: Place) => guard(() => {
    closeComposer(); setSearch(""); setFilter("all");
    go(next.kind === "drafts" ? { view: "drafts", folder: null, thread: null } : { view: null, folder: next.ref, thread: null });
    setPaneOpen(false); if (hosted) setOpenMobile(false);
  });

  const onMarker = useCallback((marker: Marker) => {
    // A list response started before this write completed may still contain the old marker.
    savedMarkers.current.set(marker.ref, { revision: ++markerRevision.current, marker });
    setThreads((current) => ({ ...current, items: current.items.map((item) => item.ref === marker.ref ? { ...item, marker } : item) }));
  }, []);
  // The row follows the mailbox flag at once; it stays in an Unread or Starred view until the list is read again, as in other mail apps.
  const onFlags = useCallback((ref: string, flags: Flags) => { setThreads((current) => ({ ...current, items: current.items.map((item) => item.ref === ref ? { ...item, ...flags } : item) })); void loadFolders(); }, [loadFolders]);
  const chooseFilter = (next: ListFilter) => { setFilter(next); setThreads(emptyView() as never); };
  const onSaved = useCallback((draft: Draft) => { setComposer((current) => current && { draftRef: draft.ref, mode: current.mode, known: current.known, quote: current.quote, key: current.key }); setRevision((value) => value + 1); setDraftList((current) => current.status !== "ready" ? current : { ...current, items: [draft, ...current.items.filter((item) => item.ref !== draft.ref)] }); }, []);
  const onDeleted = useCallback((ref: string) => { setDraftList((current) => ({ ...current, items: current.items.filter((item) => item.ref !== ref) })); setRevision((value) => value + 1); }, []);

  const canSend = connection.send === "available";
  const self = folders.account?.address;
  const reread = () => { setRevision((value) => value + 1); void loadFirst(); };
  async function undo(sent: Sent) {
    clearTimeout(delivery.current);
    try {
      const result = await api.cancelSend(connection.id, sent.ref);
      if (result.state !== "available") { notify.error(t("compose.undoFailed")); return; }
      notify.info(t("compose.undone"));
      reread(); openComposer({ draftRef: result.data.draftRef });
    } catch { notify.error(t("compose.undoFailed")); }
  }
  const onSent = (sent: Sent) => {
    closeComposer(); reread();
    notify.success(t("compose.sent"), sent.pending ? { duration: undoMilliseconds, action: { label: t("compose.undo"), onClick: () => void undo(sent) } } : undefined);
    if (sent.pending) { clearTimeout(delivery.current); delivery.current = setTimeout(reread, undoMilliseconds + 500); }
  };
  const answer = (thread: ThreadDetail, message: Message, mode: ComposeMode) => {
    const known = thread.messages.flatMap((item) => [parseSender(item.from, item.fromName), ...[...item.to, ...(item.cc ?? [])].map((value) => parseSender(value))])
      .filter((person) => person.address && person.address.toLowerCase() !== thread.self?.toLowerCase());
    const sender = parseSender(message.from, message.fromName), date = message.date ? new Date(message.date) : null;
    const quote = { heading: [displayName(sender), date && moment(date, shortDate(date))].filter(Boolean).join(", "), text: previewText(message.body, message.html) };
    const link = { mode, messageRef: message.ref, known, body: "", quote };
    if (mode === "forward") openComposer({ ...link, subject: forwardSubject(thread.subject), files: (message.attachments ?? []).map((file) => ({ name: file.name, size: file.size, mimeType: file.mimeType, value: { sourceRef: file.ref } })) });
    else openComposer({ ...link, ...replyRecipients(message, mode, thread.self), subject: replySubject(thread.subject) });
  };
  const inbox = place.kind === "folder" && (place.ref ?? "inbox").toLowerCase() === "inbox";
  const unreadCount = folders.items.find((folder) => folder.ref.toLowerCase() === "inbox")?.count;
  // Archive and trash are offered only where Undo can put the conversation back, and never into the folder that is open.
  const here = place.kind === "folder" ? (place.ref ?? "inbox").toLowerCase() : "";
  const moveFrom = (["inbox", "archive", "trash", "spam"] as const).find((folder) => folder === here);
  const canMove = connection.capabilities.updateThread === "available";
  // Spam only where the mailbox has that folder; the inbox is the way back.
  const moveTo = canMove && moveFrom ? (["inbox", "archive", "trash", "spam"] as const).filter((folder) => folder !== moveFrom && (folder !== "spam" || folders.items.some((item) => item.ref.toLowerCase() === "spam"))) : [];

  // Archive and trash take the conversation off this list at once; Undo moves it back where it was.
  async function move(ref: string, folder: Folder) {
    if (!moveFrom) return;
    try {
      const result = await api.updateThread(connection.id, ref, { folderRef: folder });
      if (result.state !== "available") { notify.error(t("thread.markerFailed")); if (result.state === "reconnect_needed") onReconnect(); return; }
      setThreads((current) => ({ ...current, items: current.items.filter((item) => item.ref !== ref) }));
      if (threadRef === ref) go({ thread: null });
      void loadFolders();
      notify.success(t(({ inbox: "list.movedInbox", archive: "list.archived", trash: "list.trashed", spam: "list.movedSpam" } as const)[folder]), { duration: undoMilliseconds, action: { label: t("compose.undo"), onClick: () => {
        void api.updateThread(connection.id, ref, { folderRef: moveFrom }).then((back) => {
          if (back.state !== "available") { notify.error(t("thread.markerFailed")); if (back.state === "reconnect_needed") onReconnect(); return; }
          void loadFirst(); void loadFolders();
        }, () => notify.error(t("thread.markerFailed")));
      } } });
    } catch { notify.error(t("thread.markerFailed")); }
  }
  async function toggleRead(item: ThreadSummary) {
    const flags = { unread: !item.unread };
    try {
      const result = await api.updateThread(connection.id, item.ref, flags);
      if (result.state !== "available") { notify.error(t("thread.markerFailed")); if (result.state === "reconnect_needed") onReconnect(); return; }
      onFlags(item.ref, flags);
    } catch { notify.error(t("thread.markerFailed")); }
  }

  async function toggleStar(item: ThreadSummary) {
    const flags = { starred: !item.starred };
    try {
      const result = await api.updateThread(connection.id, item.ref, flags);
      if (result.state !== "available") { notify.error(t("thread.markerFailed")); if (result.state === "reconnect_needed") onReconnect(); return; }
      onFlags(item.ref, flags);
    } catch { notify.error(t("thread.markerFailed")); }
  }
  async function linkPerson(ref: string, contactId: string | null): Promise<string | null> {
    try {
      const result = await api.marker(connection.id, { threadRef: ref, contactId });
      if (result.state !== "available") { if (result.state === "reconnect_needed") onReconnect(); return t(contactId ? "person.failed" : "person.unlinkFailed"); }
      onMarker(result.data);
      notify.success(t(contactId ? "person.linkedToast" : "person.unlinkedToast"));
      return null;
    } catch { return t(contactId ? "person.failed" : "person.unlinkFailed"); }
  }
  const actionsFor = (item: ThreadSummary) => ({ unread: Boolean(item.unread), starred: Boolean(item.starred), linked: Boolean(item.marker.contactId),
    onRead: () => void toggleRead(item), onStar: () => void toggleStar(item), onLink: (person: { id: string }) => linkPerson(item.ref, person.id),
    onUnlink: () => void linkPerson(item.ref, null).then((failure) => { if (failure) notify.error(failure); }), moves: moveTo, onMove: (folder: Folder) => void move(item.ref, folder) });
  const [pages, setPages] = useState<readonly PhonePage[]>([]);

  // On the phone's list the dock's round button writes a new message.
  const newMessage = useRef(() => {});
  useEffect(() => { newMessage.current = () => openComposer({}); });
  const onList = mobile && !threadRef && !composer && draftsAvailable;
  const newLabel = t("compose.new");
  useEffect(() => {
    if (!onList) return;
    publishDockAction({ label: newLabel, run: () => newMessage.current() });
    return () => publishDockAction(null);
  }, [onList, newLabel]);

  // On the phone's list the app's title is the folder, and opens the folders (with the app's other pages) as one drawer.
  const listShown = mobile && !threadRef && !composer;
  useEffect(() => {
    if (!listShown) return;
    publishTitleAction({ title: folderName, run: (other) => { setPages(other); setPaneOpen(true); } });
    return () => publishTitleAction(null);
  }, [listShown, folderName]);

  const selectedId = composer?.draftRef ?? threadRef;
  const refresh = () => { void loadFirst(); void loadFolders(); };
  const filterPane = <MailFolders view={folders} place={place} onPlace={choosePlace} onRetry={() => { setFolders({ status: "loading", items: [] }); void loadFolders(); }} onRefresh={() => { refresh(); setPaneOpen(false); }} onCompose={mobile ? undefined : () => openComposer({})} only={mobile ? "folders" : undefined} connection={connection} draftsAvailable={draftsAvailable} disconnect={disconnect} phone={mobile} />;
  const placeKey = place.kind === "drafts" ? "drafts" : `folder:${place.ref ?? ""}`;
  const discardDialog = <ConfirmDialog open={pending !== null} onOpenChange={(open) => { if (!open) setPending(null); }} tone="destructive" title={t("compose.discardTitle")} description={t("compose.discardBody")}
    confirmLabel={t("compose.discard")} cancelLabel={t("account.cancel")} onConfirm={() => { const action = pending; setPending(null); dirty.current = false; action?.(); }} />;
  // Where the open layout holds the composer.
  const composerPane = composer && <div className="contents" ref={(node) => { if (node && composerHost && composerHost.parentNode !== node) node.appendChild(composerHost); }} />;
  const composing = composer && composerHost && createPortal(<MailComposer onKept={() => setKept(true)} key={composer.key} tenantId={tenantId} canSend={canSend} onSent={onSent} api={api} connectionId={connection.id} seed={composer} onClose={closeComposer} onSaved={onSaved} onDeleted={onDeleted} onReconnect={onReconnect} onDirtyChange={(value) => { dirty.current = value; }} phone={mobile} from={self} />, composerHost);
  const threadPane = threadRef && <MailThread key={threadRef} tenantId={tenantId} api={api} connectionId={connection.id} threadRef={threadRef} canReply={canReply} onBack={() => go({ thread: null })} onMarker={onMarker} onFlags={onFlags} onReconnect={onReconnect}
    moveTo={moveTo} onMove={(ref, folder) => void move(ref, folder)} onReply={answer} onDraft={selectDraft} revision={revision} draftsAvailable={draftsAvailable} phone={mobile} />;

  const keptNotice = kept && <div role="status" className="mx-3 my-2 flex shrink-0 items-center gap-2 rounded-2xl border bg-card ps-4 pe-1 text-sm font-medium shadow-soft" data-testid="draft-kept">
    <CircleCheck className="size-4 shrink-0 text-success" aria-hidden="true" /><span className="flex-1">{t("compose.saved")}</span>
    <Button type="button" variant="ghost" size="icon-responsive" aria-label={t("compose.close")} onClick={() => setKept(false)}><X aria-hidden="true" /></Button></div>;

  // Phones (below 1024px, Harvest Mobile M5): the prototype's list with the folders in a bottom sheet, then the open message or draft full screen over the page.
  if (mobile) return <><div data-testid="mail">
    <h1 className="sr-only">{folderName}</h1>
    <div hidden={!!threadRef || !!composer}>
      {!threadRef && !composer && keptNotice}
      <PhoneMailList key={placeKey} self={self} unreadCount={unreadCount} inbox={inbox} onArchive={moveTo.includes("archive") && inbox ? (ref) => void move(ref, "archive") : undefined} onToggleRead={canMove ? (item) => void toggleRead(item) : undefined} mode={mode} threads={threads} drafts={draftList} search={search} folderName={folderName} onSearch={setSearch} onSelect={mode === "drafts" ? selectDraft : selectThread}
        onLoadMore={() => void loadMore()} onRetry={() => { (mode === "drafts" ? setDraftList : setThreads)(emptyView() as never); void loadFirst(); }} onCompose={() => openComposer({})} onFolderPane={() => setPaneOpen(true)} tenantId={tenantId} onStar={canMove ? (item) => void toggleStar(item) : undefined} actionsFor={actionsFor} filter={filter} onFilter={chooseFilter} />
    </div>
    <Sheet open={paneOpen} onOpenChange={setPaneOpen}>
      <SheetContent side="bottom" fit showCloseButton={false} className="max-h-[85dvh] gap-0 overflow-y-auto rounded-t-[26px] bg-background p-0 pt-2 pb-[env(safe-area-inset-bottom)]">
        <SheetHeader className="sr-only"><SheetTitle>{t("folders")}</SheetTitle><SheetDescription>{t("foldersDescription")}</SheetDescription></SheetHeader>
        {filterPane}
        {/* The app's other pages (Messages), then the mailbox itself. */}
        {pages.some((page) => !page.active) && <ul className="border-t px-3 py-2">{pages.filter((page) => !page.active).map((page) => { const Icon = page.icon; return <li key={page.id}>
          <Button asChild variant="ghost" className="h-11 w-full justify-start gap-3 rounded-xl px-3 font-medium"><Link href={page.href} onClick={() => setPaneOpen(false)}>{Icon && <Icon aria-hidden="true" className="size-5 shrink-0" />}{page.id === "inbox" ? t("messages") : page.label}</Link></Button></li>; })}</ul>}
        <div className="border-t"><MailFolders view={folders} place={place} onPlace={choosePlace} onRetry={() => { setFolders({ status: "loading", items: [] }); void loadFolders(); }} onRefresh={() => { refresh(); setPaneOpen(false); }} connection={connection} draftsAvailable={draftsAvailable} disconnect={disconnect} phone only="account" /></div>
      </SheetContent>
    </Sheet>
    {(composerPane || threadPane) && <section className="fixed inset-0 z-50 flex flex-col bg-background" aria-label={t("thread.label")} data-testid="thread-pane">{!composer && keptNotice}{composerPane || threadPane}</section>}
    {discardDialog}
  </div>{composing}</>;

  return <><>
    <InboxFrame mail testId="mail" title={t("title")} titleAlways hosted={hosted} slot={slot} filterPane={filterPane} labels={{ filters: t("folders"), filtersDescription: t("foldersDescription"), thread: t("thread.label") }}
      paneOpen={paneOpen} onPaneOpenChange={setPaneOpen} selected={!!threadRef || !!composer} listOpen={listOpen}
      toggleRef={toggleRef} onToggleList={hosted ? toggleList : undefined} toggleLabels={{ show: t("list.expand"), hide: t("list.collapse") }} headerless={!threadRef || !!composer}
      list={<MailList key={placeKey} self={self} unreadCount={unreadCount} mode={mode} threads={threads} drafts={draftList} search={search} selected={selectedId}
        onSearch={setSearch} onSelect={mode === "drafts" ? selectDraft : selectThread} onLoadMore={() => void loadMore()} onRetry={() => { (mode === "drafts" ? setDraftList : setThreads)(emptyView() as never); void loadFirst(); }}
        onRefresh={refresh} onCompose={() => openComposer({})} onFolderPane={() => hosted ? setOpenMobile(true) : setPaneOpen(true)}
        hosted={hosted} folderName={folderName} filter={filter} onFilter={chooseFilter} />}
      thread={composerPane || <>{keptNotice}{threadPane || <div className="flex flex-1 items-center justify-center p-6"><EmptyState size="compact" icon={MailOpen} title={t("thread.selectTitle")} description={t("thread.select")} /></div>}</>} />
    {discardDialog}
  </>{composing}</>;
}
