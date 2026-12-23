/** Harvest-owned: no kit code of its own. It composes approved kit-derived parts (the chat-app ChatListRow, the button-group15 PhoneRoundButton and the tables12 search InputGroup) in the shared PhoneListHead. Layout: the founder's harvest-mobile prototype (office.js mailbox()) under the phone list header rule of 5 Dec 2026; notes in docs/ui-sources.md. */
"use client";
import { useEffect, useRef, useState } from "react";
import { Ellipsis, FileText, Inbox as InboxIcon, Link2, Paperclip, Plus, RotateCw, Search, ShieldAlert, Star, TriangleAlert, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { ChatListRow } from "@/components/chat/chat-list-row";
import { EmptyState } from "@/components/empty-state";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { memberInitials } from "@/lib/community-members";
import { threadTime, type Draft, type ListFilter, type ThreadSummary } from "@/lib/office/mail";
import { cn } from "@/lib/utils";
import { MailFilters, type ListView } from "@/components/office/mail/mail-list";

type Props = {
  mode: "threads" | "drafts"; threads: ListView<ThreadSummary>; drafts: ListView<Draft>; search: string; folderName: string;
  onSearch: (value: string) => void; onSelect: (ref: string) => void; onLoadMore: () => void; onRetry: () => void; onCompose: () => void; onFolderPane: () => void; filter: ListFilter; onFilter: (value: ListFilter) => void;
};

/**
 * The message list on phones (Harvest Mobile M5). The shared PhoneListHead (founder rule, 5 Dec 2026) orders the search pill with the round More (the
 * folder sheet: folders, refresh, the mailbox) and new message buttons on its row, then the count line naming the open folder; then one chat row per thread (initials, subject and time, a two-line preview, and the Harvest-only person
 * link, star and unread markers). The search works exactly as on desktop (sent to the mailbox's own search after a pause, never filtered locally).
 */
export function PhoneMailList({ mode, threads, drafts, search, folderName, onSearch, onSelect, onLoadMore, onRetry, onCompose, onFolderPane, filter, onFilter }: Props) {
  const t = useTranslations("OfficeMail"), format = useFormatter();
  const view = mode === "drafts" ? drafts : threads, searching = search.trim().length > 0;
  const [draft, setDraft] = useState(search);
  const settled = useDebouncedValue(draft.trim(), 400), sent = useRef(search);
  useEffect(() => { if (mode === "threads" && settled !== sent.current) { sent.current = settled; onSearch(settled); } }, [settled, mode, onSearch]);
  useEffect(() => { sent.current = search; }, [search]);
  const submit = (value: string) => { sent.current = value; onSearch(value); };
  const clear = () => { setDraft(""); submit(""); };
  const when = (value: string | null) => {
    if (!value || !Number.isFinite(Date.parse(value))) return null;
    const date = new Date(value), today = new Date().toDateString() === date.toDateString();
    return <time dateTime={value} className="shrink-0 text-xs text-muted-foreground tabular-nums">{format.dateTime(date, today ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" })}</time>;
  };
  const avatar = (text: string) => <Avatar className="mt-0.5 size-10" aria-hidden="true"><AvatarFallback className="text-xs">{memberInitials(text)}</AvatarFallback></Avatar>;

  const loaded = view.items.length;
  return <PhoneListHead className="flex w-full min-w-0 flex-col gap-2" aria-label={t("list.label")} role="region" data-testid="list-pane">
    {mode === "threads" && <form id="phone-mail-search" role="search" {...phoneListSlot("lead")} onSubmit={(event) => { event.preventDefault(); submit(draft.trim()); }}>
      <InputGroup className="h-11 rounded-full">
        <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput type="search" value={draft} onChange={(event) => setDraft(event.target.value)} aria-label={t("search.label")} placeholder={t("search.placeholder")} maxLength={300} className="h-11" />
        {(draft || searching) && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-sm" className="size-11" aria-label={t("search.clear")} onClick={clear} data-testid="phone-search-clear"><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
      </InputGroup>
    </form>}
    <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1">
      <PhoneRoundButton label={t("folderPicker", { name: folderName })} aria-haspopup="dialog" onClick={onFolderPane} data-testid="phone-folder-picker"><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton>
      <PhoneRoundButton label={t("compose.new")} onClick={onCompose} data-testid="compose-new" data-list-add=""><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>
    </div>
    {mode === "threads" && <div {...phoneListSlot("chips")} className="min-w-0"><MailFilters filter={filter} onFilter={onFilter} className="mx-0 px-0" /></div>}
    <p data-testid="list-title" className="font-medium text-foreground">{folderName}</p>
    <p data-phone-count {...phoneListSlot("count")} className="text-muted-foreground">
      {view.status === "ready" && <>{t(mode === "drafts" ? "list.phoneCountDrafts" : "list.phoneCount", { count: loaded, more: view.nextCursor ? "more" : "all" })}</>}
    </p>

    {view.status === "loading" && <ul className="divide-y" aria-busy="true" aria-label={t("list.loading")} role="status">{[0, 1, 2, 3, 4].map((row) => <li key={row} className="flex gap-3 py-3"><Skeleton className="size-10 shrink-0 rounded-full" /><div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-4/5" /></div></li>)}</ul>}
    {view.status === "unavailable" && <EmptyState icon={ShieldAlert} title={t("unavailableTitle")} description={t("unavailable")} solid />}
    {view.status === "error" && <Alert variant="destructive" role="alert" data-testid="list-error"><AlertDescription className="flex flex-wrap items-center gap-2">{t("list.failed")}<Button type="button" variant="outline" size="responsive" onClick={onRetry}><RotateCw aria-hidden="true" />{t("retry")}</Button></AlertDescription></Alert>}
    {view.status === "ready" && view.items.length === 0 && !view.nextCursor && <div data-testid="list-empty">
      {mode === "drafts" ? <EmptyState icon={FileText} title={t("list.emptyDrafts")} solid />
        : searching ? <EmptyState icon={Search} title={t("list.noMatch")} solid action={<Button type="button" variant="outline" size="responsive" onClick={clear}>{t("list.clear")}</Button>} />
          : <EmptyState icon={InboxIcon} title={t("list.empty")} solid />}</div>}
    {view.status === "ready" && (view.items.length > 0 || view.nextCursor) && <>
      {view.partial && <Alert role="status" data-testid="partial-notice"><TriangleAlert aria-hidden="true" /><AlertDescription>{t("list.partial")}</AlertDescription></Alert>}
      <ul className="flex flex-col divide-y" data-testid="list">
        {mode === "threads" ? threads.items.map((item) => {
          const unread = Boolean(item.unread), subject = item.subject || t("list.noSubject"), from = item.from?.join(", ") || subject;
          return <ChatListRow key={item.ref} active={null} onSelect={() => onSelect(item.ref)} className="-mx-4 px-4 pe-4" buttonClassName="min-h-[4.5rem] items-start gap-3 px-0 py-3"
            nameClassName={cn("text-sm", unread ? "font-semibold" : "font-medium")} buttonProps={{ "data-testid": "row", "data-unread": unread }}
            avatar={avatar(item.from?.[0] ?? subject)} time={when(threadTime(item))}
            name={<>{unread && <span className="sr-only">{t("list.unread")} </span>}{from}{(item.messageCount ?? 1) > 1 && <span className="ms-1.5 text-xs font-normal text-muted-foreground" data-testid="message-count">{item.messageCount}</span>}</>}
            preview={<span className="min-w-0 flex-1"><span className={cn("block truncate text-[13px] text-foreground", unread && "font-semibold")} data-testid="row-subject">{subject}</span><span className="block truncate text-[13px] leading-snug text-muted-foreground">{item.snippet ?? ""}</span></span>}
            trailing={<span className="ms-auto flex shrink-0 items-center gap-1.5 self-start pt-0.5">
              {item.marker.contactId && <Link2 className="size-3.5 text-muted-foreground" role="img" aria-label={t("list.linked")} data-testid="linked-marker" />}
              {item.hasAttachment && <Paperclip className="size-3.5 text-muted-foreground" role="img" aria-label={t("list.attachment")} />}
              {item.starred && <Star className="size-3.5 fill-current text-warning" role="img" aria-label={t("list.starred")} data-testid="starred-marker" />}
              {unread && <Badge className="size-2.5 min-w-0 rounded-full p-0" aria-hidden="true" data-testid="unread-dot" />}
            </span>} />;
        }) : drafts.items.map((item) => {
          const subject = item.subject || t("list.noSubject");
          return <ChatListRow key={item.ref} active={null} onSelect={() => onSelect(item.ref)} className="-mx-4 px-4 pe-4" buttonClassName="min-h-16 items-start gap-3 px-0 py-3" nameClassName="text-sm"
            buttonProps={{ "data-testid": "draft-row" }} avatar={avatar(subject)} name={subject}
            preview={<span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{item.to.length ? item.to.join(", ") : t("list.draftNoRecipient")}</span>} />;
        })}
      </ul>
      {view.more === "error" && <Alert variant="destructive" role="alert"><AlertDescription>{t("list.moreFailed")}</AlertDescription></Alert>}
      {view.nextCursor && <div className="text-center"><Button type="button" variant="outline" size="responsive" disabled={view.more === "loading"} onClick={onLoadMore} data-testid="load-more">{view.more === "loading" ? t("list.loadingMore") : t("list.loadMore")}</Button></div>}
    </>}
  </PhoneListHead>;
}
