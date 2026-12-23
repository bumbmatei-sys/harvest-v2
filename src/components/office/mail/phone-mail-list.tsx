/** Harvest-owned: no kit code of its own. It composes the shared PhoneListHead with the button-group15 PhoneRoundButton, the tables12 search InputGroup and the mail rows, arranged to the founder-approved email drawing (23 Dec 2026); notes in docs/ui-sources.md. */
"use client";
import { useEffect, useRef, useState } from "react";
import { Archive, Ellipsis, FileText, Inbox as InboxIcon, Mail, MailOpen, PenLine, RotateCw, Search, ShieldAlert, TriangleAlert, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/empty-state";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { byDay, DayHeading, MailRow } from "@/components/office/mail/mail-row";
import { SwipeRow } from "@/components/office/mail/swipe-row";
import { DraftRow, MailFilters, type ListView } from "@/components/office/mail/mail-list";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { type Draft, type ListFilter, type ThreadSummary } from "@/lib/office/mail";
import { cn } from "@/lib/utils";

type Props = {
  mode: "threads" | "drafts"; threads: ListView<ThreadSummary>; drafts: ListView<Draft>; search: string; folderName: string; self?: string; unreadCount?: number; inbox: boolean;
  onSearch: (value: string) => void; onSelect: (ref: string) => void; onLoadMore: () => void; onRetry: () => void; onCompose: () => void; onFolderPane: () => void; filter: ListFilter; onFilter: (value: ListFilter) => void;
  /** Swipe actions, where the mailbox can do them. */
  onArchive?: (ref: string) => void; onToggleRead?: (item: ThreadSummary) => void;
};

/**
 * The message list on phones: the shared PhoneListHead with the search box and the round More (folders) button, the chips, then conversations under day
 * headings. Swipe a row left to archive it and right to mark it read or unread; both are also in the open conversation. The search works as on desktop
 * (sent to the mailbox's own search after a pause, never filtered locally).
 */
export function PhoneMailList({ mode, threads, drafts, search, folderName, self, unreadCount, inbox, onSearch, onSelect, onLoadMore, onRetry, onCompose, onFolderPane, filter, onFilter, onArchive, onToggleRead }: Props) {
  const t = useTranslations("OfficeMail");
  const view = mode === "drafts" ? drafts : threads, searching = search.trim().length > 0;
  const [draft, setDraft] = useState(search);
  const settled = useDebouncedValue(draft.trim(), 400), sent = useRef(search);
  useEffect(() => { if (mode === "threads" && settled !== sent.current) { sent.current = settled; onSearch(settled); } }, [settled, mode, onSearch]);
  useEffect(() => { sent.current = search; }, [search]);
  const submit = (value: string) => { sent.current = value; onSearch(value); };
  const clear = () => { setDraft(""); submit(""); };
  const loaded = view.items.length;
  return <PhoneListHead className="flex w-full min-w-0 flex-col gap-2" aria-label={t("list.label")} role="region" data-testid="list-pane">
    {mode === "threads" && <form id="phone-mail-search" role="search" {...phoneListSlot("lead")} onSubmit={(event) => { event.preventDefault(); submit(draft.trim()); }}>
      <InputGroup className="h-11 rounded-2xl">
        <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput type="search" value={draft} onChange={(event) => setDraft(event.target.value)} aria-label={t("search.label")} placeholder={t("search.placeholder")} maxLength={300} className="h-11" />
        {(draft || searching) && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-sm" className="size-11" aria-label={t("search.clear")} onClick={clear} data-testid="phone-search-clear"><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
      </InputGroup>
    </form>}
    <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1">
      <PhoneRoundButton label={t("folderPicker", { name: folderName })} aria-haspopup="dialog" onClick={onFolderPane} data-testid="phone-folder-picker"><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton>
      <PhoneRoundButton label={t("compose.new")} onClick={onCompose} data-testid="compose-new" data-list-add=""><PenLine aria-hidden="true" className="size-5" /></PhoneRoundButton>
    </div>
    {mode === "threads" && <div {...phoneListSlot("chips")} className="min-w-0"><MailFilters filter={filter} onFilter={onFilter} unreadCount={unreadCount} className="mx-0 px-0" /></div>}
    {/* The inbox needs no second title; another folder says its name. */}
    <p data-testid="list-title" className={cn("font-semibold text-foreground", inbox && mode === "threads" && "sr-only")}>{folderName}</p>
    <p data-phone-count {...phoneListSlot("count")} className="sr-only">
      {view.status === "ready" && <>{t(mode === "drafts" ? "list.phoneCountDrafts" : "list.phoneCount", { count: loaded, more: view.nextCursor ? "more" : "all" })}</>}
    </p>

    {view.status === "loading" && <ul className="divide-y" aria-busy="true" aria-label={t("list.loading")} role="status">{[0, 1, 2, 3, 4].map((row) => <li key={row} className="flex gap-3 py-3"><Skeleton className="size-11 shrink-0 rounded-full" /><div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-4/5" /></div></li>)}</ul>}
    {view.status === "unavailable" && <EmptyState icon={ShieldAlert} title={t("unavailableTitle")} description={t("unavailable")} solid />}
    {view.status === "error" && <Alert variant="destructive" role="alert" data-testid="list-error"><AlertDescription className="flex flex-wrap items-center gap-2">{t("list.failed")}<Button type="button" variant="outline" size="responsive" onClick={onRetry}><RotateCw aria-hidden="true" />{t("retry")}</Button></AlertDescription></Alert>}
    {view.status === "ready" && view.items.length === 0 && !view.nextCursor && <div data-testid="list-empty">
      {mode === "drafts" ? <EmptyState icon={FileText} title={t("list.emptyDrafts")} solid />
        : searching ? <EmptyState icon={Search} title={t("list.noMatch")} solid action={<Button type="button" variant="outline" size="responsive" onClick={clear}>{t("list.clear")}</Button>} />
          : <EmptyState icon={InboxIcon} title={t("list.empty")} solid />}</div>}
    {view.status === "ready" && (view.items.length > 0 || view.nextCursor) && <>
      {view.partial && <Alert role="status" data-testid="partial-notice"><TriangleAlert aria-hidden="true" /><AlertDescription>{t("list.partial")}</AlertDescription></Alert>}
      <div className="-mx-4 -mt-2" data-testid="list">
        {mode === "threads" ? byDay(threads.items).map((group, index) => <section key={group.key}>
          <DayHeading day={group.day} date={group.date} first={index === 0} />
          <ul>{group.items.map((item) => <li key={item.ref}>
            <SwipeRow left={onArchive && { label: t("list.archive"), icon: <Archive className="size-5" />, run: () => onArchive(item.ref), className: "bg-success text-background" }}
              right={onToggleRead && { label: item.unread ? t("thread.markRead") : t("thread.markUnread"), icon: item.unread ? <MailOpen className="size-5" /> : <Mail className="size-5" />, run: () => onToggleRead(item), className: "bg-primary text-primary-foreground" }}>
              <MailRow item={item} self={self} onSelect={() => onSelect(item.ref)} />
            </SwipeRow></li>)}</ul>
        </section>) : <ul>{drafts.items.map((item) => <li key={item.ref}><DraftRow item={item} onSelect={() => onSelect(item.ref)} /></li>)}</ul>}
      </div>
      {view.more === "error" && <Alert variant="destructive" role="alert"><AlertDescription>{t("list.moreFailed")}</AlertDescription></Alert>}
      {view.nextCursor && <div className="text-center"><Button type="button" variant="outline" size="responsive" disabled={view.more === "loading"} onClick={onLoadMore} data-testid="load-more">{view.more === "loading" ? t("list.loadingMore") : t("list.loadMore")}</Button></div>}
    </>}
  </PhoneListHead>;
}
