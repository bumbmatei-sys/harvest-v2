/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/mail/components/mail-display.tsx and mail-display-mobile.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { ListToggleSlot } from "@/components/inbox/inbox-frame";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, MailCheck, MailOpen, MoreHorizontal, Reply, ShieldAlert, Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMoment } from "@/components/reader-zone";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/empty-state";
import { PersonLink } from "@/components/office/mail/person-link";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { memberInitials } from "@/lib/community-members";
import { OfficeApiError, type MailApi, type Marker, type Message, type ThreadDetail } from "@/lib/office/mail";
import { notify } from "@/lib/toast";

type Load = { status: "loading" } | { status: "error" } | { status: "gone" } | { status: "ready"; data: ThreadDetail };
type Change = { read?: boolean; starred?: boolean; contactId?: string | null };

/**
 * The open thread: its messages exactly as the mailbox returns them right now (plain text, remote images never load, nothing stored by Harvest), with the
 * Harvest-only read and star markers, the explicit person link and the reply action. A failure shows an error, never invented text.
 */
export function MailThread({ tenantId, api, connectionId, threadRef, canReply, onBack, onMarker, onReply, onReconnect, phone = false }: {
  tenantId: string; api: MailApi; connectionId: string; threadRef: string; canReply: boolean;
  onBack: () => void; onMarker: (marker: Marker) => void; onReply: (thread: ThreadDetail, message: Message) => void; onReconnect: () => void;
  /** Phones (Harvest Mobile M5): the prototype's full-screen message with the star and read actions in a More menu and Reply pinned at the bottom. */
  phone?: boolean;
}) {
  const t = useTranslations("OfficeMail"), th = useTranslations("OfficeMail.thread");
  const [load, setLoad] = useState<Load>({ status: "loading" }), [busy, setBusy] = useState(false);
  const run = useRef(0), opened = useRef(false), title = useRef<HTMLHeadingElement>(null);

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

  const change = useCallback(async (fields: Change, quiet = false) => {
    setBusy(true);
    try {
      const result = await api.marker(connectionId, { threadRef, ...fields });
      if (result.state !== "available") { notify.error(th("markerFailed")); return result.state === "reconnect_needed" ? onReconnect() : undefined; }
      setLoad((current) => current.status === "ready" ? { status: "ready", data: { ...current.data, marker: result.data } } : current);
      onMarker(result.data);
      if (!quiet && fields.contactId !== undefined) notify.success(t(fields.contactId ? "person.linkedToast" : "person.unlinkedToast"));
      return null;
    } catch { notify.error(th("markerFailed")); }
    finally { setBusy(false); }
  }, [api, connectionId, threadRef, onMarker, onReconnect, t, th]);

  // Opening a thread reads it in Harvest. The mailbox's own read state is never touched.
  useEffect(() => {
    if (load.status !== "ready" || opened.current) return;
    opened.current = true;
    if (!load.data.marker.read) void Promise.resolve().then(() => change({ read: true }, true));
  }, [load, change]);

  const top = phone ? <PhoneDetailHeader title={th("label")} backLabel={th("back")} onBack={onBack} /> : null;
  const skeleton = <div className="flex-1 space-y-4 p-4" role="status" aria-busy="true" aria-label={th("loading")} data-testid="thread-loading"><Skeleton className="h-6 w-1/2" /><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" /></div>;
  if (load.status === "loading") return top ? <div className="flex min-h-0 flex-1 flex-col">{top}{skeleton}</div> : skeleton;
  const back = top ?? <div className="border-b p-2"><Button type="button" variant="ghost" size="icon-responsive" className="md:hidden" aria-label={th("back")} onClick={onBack} data-testid="thread-back"><ArrowLeft aria-hidden="true" /></Button></div>;
  if (load.status === "gone") return <div className="flex flex-1 flex-col">{back}<div className="p-4"><EmptyState icon={ShieldAlert} title={th("gone")} solid /></div></div>;
  if (load.status === "error") return <div className="flex flex-1 flex-col">{back}<div className="p-4"><Alert variant="destructive" role="alert" data-testid="thread-error"><AlertDescription className="flex flex-wrap items-center gap-2">{th("failed")}
    <Button type="button" variant="outline" size="responsive" onClick={() => { setLoad({ status: "loading" }); void read(); }}>{t("retry")}</Button></AlertDescription></Alert></div></div>;

  const { data } = load, marker = data.marker, last = data.messages.at(-1);
  const person = <PersonLink tenantId={tenantId} contactId={marker.contactId} busy={busy}
    onLink={async (item) => { const done = await change({ contactId: item.id }); return done === null ? null : t("person.failed"); }}
    onUnlink={() => void change({ contactId: null })} />;
  if (phone) return <div className="flex min-h-0 flex-1 flex-col" data-testid="thread" data-thread={data.ref}>
    <PhoneDetailHeader title={th("label")} backLabel={th("back")} onBack={onBack} action={<DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild><PhoneRoundButton label={th("actions")} disabled={busy} data-testid="thread-actions"><MoreHorizontal aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem className="min-h-11" onSelect={() => void change({ starred: !marker.starred })} data-testid="star-toggle" data-pressed={marker.starred}>
          <Star className={marker.starred ? "fill-current text-warning" : undefined} aria-hidden="true" />{marker.starred ? th("unstar") : th("star")}</DropdownMenuItem>
        <DropdownMenuItem className="min-h-11" onSelect={() => void change({ read: !marker.read })} data-testid="read-toggle">
          {marker.read ? <MailOpen aria-hidden="true" /> : <MailCheck aria-hidden="true" />}{marker.read ? th("markUnread") : th("markRead")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>} />
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4" data-testid="messages">
      <h2 ref={title} tabIndex={-1} className="flex items-start gap-2 break-words pt-2 text-xl font-semibold tracking-tight outline-none" data-testid="thread-subject">
        <span className="min-w-0 flex-1">{data.subject || t("list.noSubject")}</span>
        {marker.starred && <Star className="mt-1.5 size-4 shrink-0 fill-current text-warning" role="img" aria-label={t("list.starred")} data-testid="starred-marker" />}</h2>
      <div className="flex flex-wrap items-center gap-2 py-2">{person}</div>
      <div className="divide-y">{data.messages.map((message) => <PhoneMessage key={message.ref} message={message} />)}</div>
    </div>
    <div className="shrink-0 border-t px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
      <Button type="button" size="responsive" className="w-full rounded-full" disabled={!canReply || !last} onClick={() => last && onReply(data, last)} data-testid="reply"><Reply aria-hidden="true" />{th("reply")}</Button>
    </div>
  </div>;
  return <div className="flex min-h-0 flex-1 flex-col" data-testid="thread" data-thread={data.ref}>
    <header className="flex flex-wrap items-center gap-2 border-b p-2 md:px-3">
      <Button type="button" variant="ghost" size="icon-responsive" className="md:hidden" aria-label={th("back")} onClick={onBack} data-testid="thread-back"><ArrowLeft aria-hidden="true" /></Button>
      <ListToggleSlot />
      <h2 ref={title} tabIndex={-1} className="min-w-0 flex-1 basis-40 truncate text-base font-semibold outline-none" data-testid="thread-subject">{data.subject || t("list.noSubject")}</h2>
      <Button type="button" variant="outline" size="icon-responsive" aria-pressed={marker.starred} disabled={busy} aria-label={marker.starred ? th("unstar") : th("star")} onClick={() => void change({ starred: !marker.starred })} data-testid="star-toggle">
        <Star className={marker.starred ? "fill-current text-warning" : undefined} aria-hidden="true" /></Button>
      <Button type="button" variant="outline" size="icon-responsive" disabled={busy} aria-label={marker.read ? th("markUnread") : th("markRead")} onClick={() => void change({ read: !marker.read })} data-testid="read-toggle">
        {marker.read ? <MailOpen aria-hidden="true" /> : <MailCheck aria-hidden="true" />}</Button>
      <Button type="button" size="responsive" disabled={!canReply || !last} onClick={() => last && onReply(data, last)} data-testid="reply"><Reply aria-hidden="true" />{th("reply")}</Button>
    </header>
    <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">{person}</div>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 md:p-4" data-testid="messages">
      {data.messages.map((message) => <MessageCard key={message.ref} message={message} />)}
    </div>
  </div>;
}

function MessageCard({ message }: { message: Message }) {
  const th = useTranslations("OfficeMail.thread"), moment = useMoment();
  const when = message.date && Number.isFinite(Date.parse(message.date)) ? moment(new Date(message.date), { dateStyle: "medium", timeStyle: "short" }) : null;
  return <article className="rounded-lg border bg-card p-3" data-testid="message">
    <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-sm">
      <dt className="text-muted-foreground">{th("from")}</dt><dd className="min-w-0 break-words font-medium" data-testid="message-from">{message.from}</dd>
      <dt className="text-muted-foreground">{th("to")}</dt><dd className="min-w-0 break-words">{message.to.join(", ")}</dd>
    </dl>
    {when && <time dateTime={message.date} className="mt-1 block text-xs text-muted-foreground">{when}</time>}
    {message.bodyUnavailable
      ? <p className="mt-3 text-sm text-muted-foreground" data-testid="body-unavailable">{th("noText")}</p>
      : <p className="mt-3 whitespace-pre-wrap break-words text-sm" data-testid="message-body">{message.body}</p>}
  </article>;
}

/** One message of the full-screen thread on phones (prototype: initials, sender, "To" line with the date, then the text; a rule between messages). */
function PhoneMessage({ message }: { message: Message }) {
  const th = useTranslations("OfficeMail.thread"), moment = useMoment();
  const when = message.date && Number.isFinite(Date.parse(message.date)) ? moment(new Date(message.date), { dateStyle: "medium", timeStyle: "short" }) : null;
  return <article className="py-4" data-testid="message">
    <div className="flex items-start gap-3">
      <Avatar className="size-9" aria-hidden="true"><AvatarFallback className="text-xs">{memberInitials(message.from.replace(/<[^>]*>/, "").trim() || message.from)}</AvatarFallback></Avatar>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-medium" data-testid="message-from">{message.from}</p>
        <p className="break-words text-xs text-muted-foreground">{th("to")} {message.to.join(", ")}</p>
        {when && <p className="text-xs text-muted-foreground"><time dateTime={message.date}>{when}</time></p>}
      </div>
    </div>
    {message.bodyUnavailable
      ? <p className="mt-3 text-sm text-muted-foreground" data-testid="body-unavailable">{th("noText")}</p>
      : <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed" data-testid="message-body">{message.body}</p>}
  </article>;
}
