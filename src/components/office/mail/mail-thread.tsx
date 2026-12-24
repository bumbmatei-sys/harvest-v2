/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/mail/components/mail-display.tsx and mail-display-mobile.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { ListToggleSlot } from "@/components/inbox/inbox-frame";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { resetScrollChrome, useScrollChrome } from "@/components/phone-nav/scroll-chrome";
import Link from "next/link";
import { Archive, ArrowLeft, FileText, Forward, MailCheck, MailOpen, MoreHorizontal, Reply, ReplyAll, ShieldAlert, Trash2, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/empty-state";
import { MailActions, type MailActionSet } from "@/components/office/mail/mail-actions";
import { PersonLink } from "@/components/office/mail/person-link";
import { MailMessage } from "@/components/office/mail/mail-message";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { MailAvatar, MailStar } from "@/components/office/mail/mail-avatar";
import { displayName, firstName, isSelf, parseSender } from "@/lib/office/mail-people";
import { cn } from "@/lib/utils";
import { OfficeApiError, replyRecipients, type ComposeMode, type Draft, type Flags, type Folder, type MailApi, type Marker, type Message, type ThreadDetail } from "@/lib/office/mail";
import { notify } from "@/lib/toast";

type Load = { status: "loading" } | { status: "error" } | { status: "gone" } | { status: "ready"; data: ThreadDetail };

/**
 * The open conversation: its messages exactly as the mailbox returns them right now, stacked with the newest (and any unread) open and older ones
 * folded to a line. Read and star are the mailbox's own flags; the person link is Harvest's. A failure shows an error, never invented text.
 */
export function MailThread({ tenantId, api, connectionId, threadRef, canReply, onBack, onMarker, onFlags, onReply, onDraft, onMove, moveTo = [], onReconnect, revision = 0, draftsAvailable = false, phone = false }: {
  tenantId: string; api: MailApi; connectionId: string; threadRef: string; canReply: boolean;
  onBack: () => void; onMarker: (marker: Marker) => void; onFlags: (threadRef: string, flags: Flags) => void; onReply: (thread: ThreadDetail, message: Message, mode: ComposeMode) => void; onDraft: (draftRef: string) => void; onReconnect: () => void;
  /** Moves when something was sent or saved, so the conversation and its drafts are read again. */
  revision?: number; draftsAvailable?: boolean;
  /** Archive and trash: which of them this folder offers, and the move itself. */
  onMove?: (threadRef: string, folder: Folder) => void; moveTo?: readonly Folder[];
  /** Phones: the full-screen conversation with the star and read actions in a More menu and Reply pinned at the bottom. */
  phone?: boolean;
}) {
  const t = useTranslations("OfficeMail"), th = useTranslations("OfficeMail.thread");
  const [load, setLoad] = useState<Load>({ status: "loading" }), [busy, setBusy] = useState(false), [toggled, setToggled] = useState<Record<string, boolean>>({});
  const run = useRef(0), opened = useRef(false), title = useRef<HTMLHeadingElement>(null);
  // Phones: the action bar steps aside while reading down and returns on the way back up.
  const { hidden } = useScrollChrome();
  useEffect(() => () => resetScrollChrome(), []);
  // Phones: the quiet reply row is never shown half under the floating bar; it steps out while the bar lies over it.
  const replyRow = useRef<HTMLDivElement>(null), barPlace = useRef<HTMLDivElement>(null), [covered, setCovered] = useState(false);
  const measure = useCallback(() => {
    const row = replyRow.current?.getBoundingClientRect(), place = barPlace.current?.getBoundingClientRect();
    setCovered(Boolean(row && place && !hidden && row.bottom > place.top && row.top < place.bottom));
  }, [hidden]);
  useLayoutEffect(measure);
  useEffect(() => {
    const scroller = replyRow.current?.parentElement;
    if (!scroller) return;
    // Text and pictures that arrive later move the row too.
    const observer = new ResizeObserver(measure);
    for (const node of [scroller, ...scroller.children]) observer.observe(node);
    return () => observer.disconnect();
  }, [measure, load.status]);
  // How many messages at the end open on arrival, decided once from whether the conversation was unread then.
  const [arrived, setArrived] = useState(1);

  const read = useCallback(async () => {
    const mine = ++run.current, controller = new AbortController();
    try {
      const result = await api.thread(connectionId, threadRef, controller.signal);
      if (mine !== run.current) return;
      if (result.state === "available") setLoad({ status: "ready", data: result.data });
      else if (result.state === "reconnect_needed") onReconnect();
      else setLoad({ status: "error" });
    } catch (error) {
      if (mine !== run.current || (error instanceof DOMException && error.name === "AbortError")) return;
      setLoad({ status: error instanceof OfficeApiError && error.unavailable ? "gone" : "error" });
    }
  }, [api, connectionId, threadRef, onReconnect]);
  useEffect(() => { void Promise.resolve().then(read); const current = run; return () => { current.current++; }; }, [read, revision]);

  // Unsent answers belong to their conversation: they are listed under it until sent or deleted.
  const [drafts, setDrafts] = useState<Draft[]>([]);
  useEffect(() => {
    if (!draftsAvailable) return;
    const controller = new AbortController();
    api.drafts(connectionId, undefined, controller.signal).then((result) => { if (result.state === "available") setDrafts(result.data.items.filter((draft) => draft.threadRef === threadRef)); }, () => undefined);
    return () => controller.abort();
  }, [api, connectionId, threadRef, draftsAvailable, revision]);

  const flag = useCallback(async (flags: Flags) => {
    setBusy(true);
    try {
      const result = await api.updateThread(connectionId, threadRef, flags);
      if (result.state !== "available") { notify.error(th("markerFailed")); if (result.state === "reconnect_needed") onReconnect(); return; }
      setLoad((current) => current.status === "ready" ? { status: "ready", data: { ...current.data, ...flags } } : current);
      onFlags(threadRef, flags);
    } catch { notify.error(th("markerFailed")); }
    finally { setBusy(false); }
  }, [api, connectionId, threadRef, onFlags, onReconnect, th]);

  const link = useCallback(async (contactId: string | null) => {
    setBusy(true);
    try {
      const result = await api.marker(connectionId, { threadRef, contactId });
      if (result.state !== "available") { notify.error(th("markerFailed")); return result.state === "reconnect_needed" ? onReconnect() : undefined; }
      setLoad((current) => current.status === "ready" ? { status: "ready", data: { ...current.data, marker: result.data } } : current);
      onMarker(result.data);
      notify.success(t(contactId ? "person.linkedToast" : "person.unlinkedToast"));
      return null;
    } catch { notify.error(th("markerFailed")); }
    finally { setBusy(false); }
  }, [api, connectionId, threadRef, onMarker, onReconnect, t, th]);

  // Opening a conversation reads it.
  useEffect(() => {
    if (load.status !== "ready" || opened.current) return;
    opened.current = true;
    if (load.data.unread) void Promise.resolve().then(() => { setArrived(2); return flag({ unread: false }); });
  }, [load, flag]);

  const top = phone ? <PhoneDetailHeader title={th("label")} backLabel={th("back")} onBack={onBack} /> : null;
  const skeleton = <div className="flex-1 space-y-4 p-4" role="status" aria-busy="true" aria-label={th("loading")} data-testid="thread-loading"><Skeleton className="h-6 w-1/2" /><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" /></div>;
  if (load.status === "loading") return top ? <div className="flex min-h-0 flex-1 flex-col">{top}{skeleton}</div> : skeleton;
  const back = top ?? <div className="border-b p-2"><Button type="button" variant="ghost" size="icon-responsive" className="xl:hidden" aria-label={th("back")} onClick={onBack} data-testid="thread-back"><ArrowLeft aria-hidden="true" /></Button></div>;
  if (load.status === "gone") return <div className="flex flex-1 flex-col">{back}<div className="p-4"><EmptyState icon={ShieldAlert} title={th("gone")} solid /></div></div>;
  if (load.status === "error") return <div className="flex flex-1 flex-col">{back}<div className="p-4"><Alert variant="destructive" role="alert" data-testid="thread-error"><AlertDescription className="flex flex-wrap items-center gap-2">{th("failed")}
    <Button type="button" variant="outline" size="responsive" onClick={() => { setLoad({ status: "loading" }); void read(); }}>{t("retry")}</Button></AlertDescription></Alert></div></div>;

  const { data } = load, marker = data.marker, last = data.messages.at(-1), unread = Boolean(data.unread), starred = Boolean(data.starred);
  // The person on the other side: the newest sender who is not the mailbox itself.
  const other = [...data.messages].reverse().map((message) => parseSender(message.from, message.fromName)).find((person) => !isSelf(person, data.self));
  const names = Object.fromEntries(data.messages.map((message) => parseSender(message.from, message.fromName)).filter((sender) => sender.name).map((sender) => [sender.address.toLowerCase(), sender.name]));
  const picker = <PersonLink tenantId={tenantId} contactId={marker.contactId} busy={busy}
      onLink={async (item) => { const done = await link(item.id); return done === null ? null : t("person.failed"); }}
      onUnlink={() => void link(null)} />;
  const person = <div className="flex flex-wrap items-center gap-2">
    {!marker.contactId && other ? <PersonMatch tenantId={tenantId} address={other.address} fallback={picker} /> : picker}
  </div>;
  const isOpen = (message: Message, index: number) => toggled[message.ref] ?? index >= data.messages.length - arrived;
  const messages = <div className="flex flex-col gap-3" data-testid="message-list">{data.messages.map((message, index) => {
    const open = isOpen(message, index);
    return <MailMessage key={message.ref} message={message} self={data.self} names={names} open={open} onToggle={() => setToggled((current) => ({ ...current, [message.ref]: !open }))} />;
  })}</div>;
  const more = !!last && (() => { const all = replyRecipients(last, "replyAll", data.self); return all.to.length + all.cc.length > 1; })();
  const act = (mode: ComposeMode) => () => { if (last) onReply(data, last, mode); };
  const unsent = drafts.length > 0 && <ul className="space-y-2" data-testid="thread-drafts">{drafts.map((draft) => <li key={draft.ref}>
    <Button type="button" variant="outline" size="responsive" className="h-12 w-full justify-start gap-2 rounded-2xl font-normal" onClick={() => onDraft(draft.ref)} data-testid="thread-draft">
      <FileText aria-hidden="true" /><span className="shrink-0 font-medium text-destructive">{th("draft")}</span><span className="truncate text-muted-foreground">{draft.body || draft.subject}</span>
    </Button></li>)}</ul>;
  const heading = <h2 ref={title} tabIndex={-1} className="flex items-start gap-2 break-words text-[22px] leading-tight font-bold tracking-tight outline-none lg:text-[25px]" data-testid="thread-subject">
    <span className="min-w-0 flex-1">{data.subject || t("list.noSubject")}</span>
    {starred && <MailStar className="mt-1 size-5 shrink-0" role="img" aria-label={t("list.starred")} data-testid="starred-marker" />}</h2>;
  const moreMenu = (trigger: React.ReactElement) => <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-56" sheetTitle={th("actions")}>
      <DropdownMenuItem className="min-h-11" onSelect={() => void flag({ starred: !starred })} data-testid="star-toggle" data-pressed={starred}>
        <MailStar on={starred} aria-hidden="true" />{starred ? th("unstar") : th("star")}</DropdownMenuItem>
      <DropdownMenuItem className="min-h-11" onSelect={() => void flag({ unread: !unread })} data-testid="read-toggle">
        {unread ? <MailCheck aria-hidden="true" /> : <MailOpen aria-hidden="true" />}{unread ? th("markRead") : th("markUnread")}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
  const moves = onMove ? [{ folder: "archive" as const, label: th("archive"), Icon: Archive }, { folder: "trash" as const, label: th("trash"), Icon: Trash2 }].filter((move) => moveTo.includes(move.folder)) : [];
  const disabled = !canReply || !last;

  const phoneRound = "size-[46px] rounded-full shadow-soft", barTool = "size-11 rounded-full";
  const drawer: MailActionSet = { unread, starred, linked: Boolean(marker.contactId), onRead: () => void flag({ unread: !unread }), onStar: () => void flag({ starred: !starred }),
    onLink: async (item) => (await link(item.id)) === null ? null : t("person.failed"), onUnlink: () => void link(null), moves: moveTo, onMove: (folder) => onMove?.(data.ref, folder) };
  const subject = data.subject || t("list.noSubject");
  if (phone) return <div className="relative flex min-h-0 flex-1 flex-col" data-testid="thread" data-thread={data.ref}>
    <header data-density="comfortable" className="flex shrink-0 items-center gap-2 px-3.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
      <Button type="button" variant="outline" size="icon" className={phoneRound} aria-label={th("back")} onClick={onBack} data-testid="phone-detail-back"><ArrowLeft aria-hidden="true" className="size-5" /></Button>
      <p className="min-w-0 flex-1 truncate text-center text-[13px] text-muted-foreground" data-testid="message-count">{th("messageCount", { count: data.messages.length })}</p>
      <Button type="button" variant="outline" size="icon" className={phoneRound} aria-label={starred ? th("unstar") : th("star")} aria-pressed={starred} disabled={busy} onClick={() => void flag({ starred: !starred })} data-testid="star-toggle"><MailStar on={starred} aria-hidden="true" className="size-5" /></Button>
    </header>
    {/* The space at the end keeps the last line clear of the floating bar. */}
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto scroll-pb-24 px-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))]" data-scroll-chrome-root="" onScroll={measure} data-testid="messages">
      <div className="space-y-2 px-2 pt-1 text-center">
        <h2 ref={title} tabIndex={-1} className="line-clamp-3 break-words text-[22px] leading-tight font-bold tracking-tight outline-none" data-testid="thread-subject">{data.subject || t("list.noSubject")}</h2>
        {/* Only what there is to show: the linked person, or a sender found in People. */}
        <div className="flex justify-center empty:hidden">{marker.contactId ? picker : other ? <PersonMatch tenantId={tenantId} address={other.address} fallback={null} /> : null}</div>
      </div>
      <div className="flex flex-col gap-3" data-testid="message-list">{data.messages.map((message, index) => {
        const open = isOpen(message, index), everyone = replyRecipients(message, "replyAll", data.self);
        return <MailMessage key={message.ref} message={message} self={data.self} names={names} open={open} onToggle={() => setToggled((current) => ({ ...current, [message.ref]: !open }))}
          actions={{ disabled: !canReply, onReply: () => onReply(data, message, "reply"), menu: (trigger) => <MailActions tenantId={tenantId} title={subject} trigger={trigger} actions={drawer}
            answer={{ disabled: !canReply, replyAll: everyone.to.length + everyone.cc.length > 1 ? () => onReply(data, message, "replyAll") : undefined, forward: () => onReply(data, message, "forward") }} /> }} />;
      })}</div>
      {unsent}
      <div ref={replyRow} className={cn("flex gap-2", covered && "pointer-events-none opacity-0")} data-testid="reply-row">
        <Button type="button" variant="ghost" size="responsive" className="h-11 flex-1 px-1 text-muted-foreground" disabled={disabled} onClick={act("reply")} data-testid="reply"><Reply aria-hidden="true" />{th("reply")}</Button>
        {more && <Button type="button" variant="ghost" size="responsive" className="h-11 flex-1 px-1 text-muted-foreground" disabled={disabled} onClick={act("replyAll")} data-testid="reply-all"><ReplyAll aria-hidden="true" />{th("replyAll")}</Button>}
        <Button type="button" variant="ghost" size="responsive" className="h-11 flex-1 px-1 text-muted-foreground" disabled={disabled} onClick={act("forward")} data-testid="forward"><Forward aria-hidden="true" />{th("forward")}</Button>
      </div>
    </div>
    {/* Floats over the page; reading down sends it away, scrolling back brings it. */}
    <div ref={barPlace} className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div role="toolbar" aria-label={th("actions")} data-density="comfortable" data-scroll-chrome="own" inert={hidden} data-testid="action-bar"
        className={cn("pointer-events-auto flex items-center gap-1 rounded-full border bg-card px-1.5 py-1 shadow-soft transition-[translate,opacity] duration-200 motion-reduce:transition-none", hidden && "translate-y-24 opacity-0")}>
        <Button type="button" variant="ghost" size="icon" className={barTool} aria-label={unread ? th("markRead") : th("markUnread")} disabled={busy} onClick={() => void flag({ unread: !unread })} data-testid="read-toggle">
          {unread ? <MailCheck aria-hidden="true" /> : <MailOpen aria-hidden="true" />}</Button>
        {[...moves].reverse().map(({ folder, label, Icon }) => <Button key={folder} type="button" variant="ghost" size="icon" className={barTool} aria-label={label} onClick={() => onMove!(data.ref, folder)} data-testid={folder}><Icon aria-hidden="true" /></Button>)}
        {!marker.contactId && <PersonLink compact tenantId={tenantId} contactId={null} busy={busy} onLink={async (item) => (await link(item.id)) === null ? null : t("person.failed")} onUnlink={() => undefined} />}
        <MailActions tenantId={tenantId} title={subject} actions={drawer} trigger={<Button type="button" variant="ghost" size="icon" className={barTool} aria-label={th("actions")} data-testid="thread-actions"><MoreHorizontal aria-hidden="true" /></Button>} />
      </div>
    </div>
  </div>;
  const round = "size-11 rounded-full shadow-soft";
  return <div className="flex min-h-0 flex-1 flex-col" data-testid="thread" data-thread={data.ref}>
    <header className="flex flex-wrap items-center gap-2 px-6 pt-3 pb-2">
      <Button type="button" variant="outline" size="icon" className={cn(round, "xl:hidden")} aria-label={th("back")} onClick={onBack} data-testid="thread-back"><ArrowLeft aria-hidden="true" /></Button>
      <ListToggleSlot />
      {moves.map(({ folder, label, Icon }) => <Button key={folder} type="button" variant="outline" size="icon" className={round} aria-label={label} onClick={() => onMove!(data.ref, folder)} data-testid={folder}><Icon aria-hidden="true" /></Button>)}
      {moreMenu(<Button type="button" variant="outline" size="icon" className={round} aria-label={th("actions")} disabled={busy} data-testid="thread-actions"><MoreHorizontal aria-hidden="true" /></Button>)}
      <span className="flex-1" />
      {person}
    </header>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 pb-6" data-testid="messages">
      <div className="px-0.5 pt-1 pb-1">{heading}</div>
      {messages}
      {unsent}
      <div className="space-y-3 rounded-[20px] border bg-card px-5 py-4 shadow-soft" data-testid="reply-box">
        <Button type="button" variant="ghost" className="h-11 w-full justify-start gap-3 px-0 font-normal text-muted-foreground hover:bg-transparent" disabled={disabled} onClick={act("reply")}>
          <MailAvatar label={th("you")} self className="size-9 text-xs" />{th("replyTo", { name: other ? firstName(other) || displayName(other) : "" })}</Button>
        <div data-density="comfortable" className="flex flex-wrap items-center gap-2">
          <Button type="button" className="h-12 rounded-full px-6 text-base" disabled={disabled} onClick={act("reply")} data-testid="reply"><Reply aria-hidden="true" />{th("reply")}</Button>
          <span className="flex-1" />
          {more && <Button type="button" variant="outline" size="icon" className={round} aria-label={th("replyAll")} disabled={disabled} onClick={act("replyAll")} data-testid="reply-all"><ReplyAll aria-hidden="true" /></Button>}
          <Button type="button" variant="outline" size="icon" className={round} aria-label={th("forward")} disabled={disabled} onClick={act("forward")} data-testid="forward"><Forward aria-hidden="true" /></Button>
        </div>
      </div>
    </div>
  </div>;
}

/** Says when the sender's address belongs to someone in People, with a way to their record; otherwise the link picker. Nothing is stored and nobody is created. */
function PersonMatch({ tenantId, address, fallback }: { tenantId: string; address: string; fallback: React.ReactNode }) {
  const t = useTranslations("OfficeMail.person");
  const [found, setFound] = useState<{ address: string; id: string; name: string } | null>(null);
  useEffect(() => {
    if (!address) return;
    const controller = new AbortController();
    fetch(`/api/workspaces/${tenantId}/contacts?${new URLSearchParams({ q: address })}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => response.ok ? (await response.json() as { rows?: { id: string; name: string; identifiers?: { kind: string; value: string }[] }[] }).rows ?? [] : [])
      .then((rows) => { const row = rows.find((item) => item.identifiers?.some((entry) => entry.kind === "email" && entry.value.toLowerCase() === address.toLowerCase())); if (row) setFound({ address, id: row.id, name: row.name }); }, () => undefined);
    return () => controller.abort();
  }, [tenantId, address]);
  if (!found || found.address !== address) return <>{fallback}</>;
  return <Button asChild variant="secondary" size="responsive" className="rounded-xl text-[13px]"><Link href={`/workspaces/${tenantId}/crm/people/${found.id}`} prefetch={false} data-testid="person-match"><UserRound aria-hidden="true" />{t("inPeople", { name: found.name })}</Link></Button>;
}
