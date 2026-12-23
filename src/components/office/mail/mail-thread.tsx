/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/mail/components/mail-display.tsx and mail-display-mobile.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { ListToggleSlot } from "@/components/inbox/inbox-frame";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, MailCheck, MailOpen, MoreHorizontal, Reply, ShieldAlert, Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/empty-state";
import { PersonLink } from "@/components/office/mail/person-link";
import { MailMessage } from "@/components/office/mail/mail-message";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { OfficeApiError, type Flags, type MailApi, type Marker, type Message, type ThreadDetail } from "@/lib/office/mail";
import { notify } from "@/lib/toast";

type Load = { status: "loading" } | { status: "error" } | { status: "gone" } | { status: "ready"; data: ThreadDetail };

/**
 * The open conversation: its messages exactly as the mailbox returns them right now, stacked with the newest (and any unread) open and older ones
 * folded to a line. Read and star are the mailbox's own flags; the person link is Harvest's. A failure shows an error, never invented text.
 */
export function MailThread({ tenantId, api, connectionId, threadRef, canReply, onBack, onMarker, onFlags, onReply, onReconnect, phone = false }: {
  tenantId: string; api: MailApi; connectionId: string; threadRef: string; canReply: boolean;
  onBack: () => void; onMarker: (marker: Marker) => void; onFlags: (threadRef: string, flags: Flags) => void; onReply: (thread: ThreadDetail, message: Message) => void; onReconnect: () => void;
  /** Phones: the full-screen conversation with the star and read actions in a More menu and Reply pinned at the bottom. */
  phone?: boolean;
}) {
  const t = useTranslations("OfficeMail"), th = useTranslations("OfficeMail.thread");
  const [load, setLoad] = useState<Load>({ status: "loading" }), [busy, setBusy] = useState(false), [toggled, setToggled] = useState<Record<string, boolean>>({});
  const run = useRef(0), opened = useRef(false), title = useRef<HTMLHeadingElement>(null);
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
  useEffect(() => { void Promise.resolve().then(read); const current = run; return () => { current.current++; }; }, [read]);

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
  const back = top ?? <div className="border-b p-2"><Button type="button" variant="ghost" size="icon-responsive" className="md:hidden" aria-label={th("back")} onClick={onBack} data-testid="thread-back"><ArrowLeft aria-hidden="true" /></Button></div>;
  if (load.status === "gone") return <div className="flex flex-1 flex-col">{back}<div className="p-4"><EmptyState icon={ShieldAlert} title={th("gone")} solid /></div></div>;
  if (load.status === "error") return <div className="flex flex-1 flex-col">{back}<div className="p-4"><Alert variant="destructive" role="alert" data-testid="thread-error"><AlertDescription className="flex flex-wrap items-center gap-2">{th("failed")}
    <Button type="button" variant="outline" size="responsive" onClick={() => { setLoad({ status: "loading" }); void read(); }}>{t("retry")}</Button></AlertDescription></Alert></div></div>;

  const { data } = load, marker = data.marker, last = data.messages.at(-1), unread = Boolean(data.unread), starred = Boolean(data.starred);
  const person = <PersonLink tenantId={tenantId} contactId={marker.contactId} busy={busy}
    onLink={async (item) => { const done = await link(item.id); return done === null ? null : t("person.failed"); }}
    onUnlink={() => void link(null)} />;
  const messages = <div className="divide-y" data-testid="message-list">{data.messages.map((message, index) => {
    const open = toggled[message.ref] ?? index >= data.messages.length - arrived;
    return <MailMessage key={message.ref} message={message} open={open} onToggle={() => setToggled((current) => ({ ...current, [message.ref]: !open }))} />;
  })}</div>;
  const reply = (className?: string) => <Button type="button" size="responsive" className={className} disabled={!canReply || !last} onClick={() => last && onReply(data, last)} data-testid="reply"><Reply aria-hidden="true" />{th("reply")}</Button>;

  if (phone) return <div className="flex min-h-0 flex-1 flex-col" data-testid="thread" data-thread={data.ref}>
    <PhoneDetailHeader title={th("label")} backLabel={th("back")} onBack={onBack} action={<DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild><PhoneRoundButton label={th("actions")} disabled={busy} data-testid="thread-actions"><MoreHorizontal aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56" sheetTitle={th("actions")}>
        <DropdownMenuItem className="min-h-11" onSelect={() => void flag({ starred: !starred })} data-testid="star-toggle" data-pressed={starred}>
          <Star className={starred ? "fill-current text-warning" : undefined} aria-hidden="true" />{starred ? th("unstar") : th("star")}</DropdownMenuItem>
        <DropdownMenuItem className="min-h-11" onSelect={() => void flag({ unread: !unread })} data-testid="read-toggle">
          {unread ? <MailCheck aria-hidden="true" /> : <MailOpen aria-hidden="true" />}{unread ? th("markRead") : th("markUnread")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>} />
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4" data-testid="messages">
      <h2 ref={title} tabIndex={-1} className="flex items-start gap-2 break-words pt-2 text-xl font-semibold tracking-tight outline-none" data-testid="thread-subject">
        <span className="min-w-0 flex-1">{data.subject || t("list.noSubject")}</span>
        {starred && <Star className="mt-1.5 size-4 shrink-0 fill-current text-warning" role="img" aria-label={t("list.starred")} data-testid="starred-marker" />}</h2>
      <div className="flex flex-wrap items-center gap-2 py-2">{person}</div>
      {messages}
    </div>
    <div className="shrink-0 border-t px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">{reply("w-full rounded-full")}</div>
  </div>;
  return <div className="flex min-h-0 flex-1 flex-col" data-testid="thread" data-thread={data.ref}>
    <header className="flex flex-wrap items-center gap-2 border-b p-2 md:px-3">
      <Button type="button" variant="ghost" size="icon-responsive" className="md:hidden" aria-label={th("back")} onClick={onBack} data-testid="thread-back"><ArrowLeft aria-hidden="true" /></Button>
      <ListToggleSlot />
      <h2 ref={title} tabIndex={-1} className="min-w-0 flex-1 basis-40 truncate text-base font-semibold outline-none" data-testid="thread-subject">{data.subject || t("list.noSubject")}</h2>
      <Button type="button" variant="outline" size="icon-responsive" aria-pressed={starred} disabled={busy} aria-label={starred ? th("unstar") : th("star")} onClick={() => void flag({ starred: !starred })} data-testid="star-toggle">
        <Star className={starred ? "fill-current text-warning" : undefined} aria-hidden="true" /></Button>
      <Button type="button" variant="outline" size="icon-responsive" disabled={busy} aria-label={unread ? th("markRead") : th("markUnread")} onClick={() => void flag({ unread: !unread })} data-testid="read-toggle">
        {unread ? <MailCheck aria-hidden="true" /> : <MailOpen aria-hidden="true" />}</Button>
      {reply()}
    </header>
    <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">{person}</div>
    <div className="min-h-0 flex-1 overflow-y-auto px-3 md:px-4" data-testid="messages">{messages}</div>
  </div>;
}
