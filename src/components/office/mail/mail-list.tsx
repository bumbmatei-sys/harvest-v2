/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/mail/components/mail-list.tsx and mail.tsx; code written for Harvest, no kit code copied. Arranged to the founder-approved email drawing (23 Dec 2026). Harvest notes: docs/ui-sources.md. */
"use client";
import { useEffect, useRef, useState } from "react";
import { FileText, Inbox as InboxIcon, ListFilter, PenLine, RotateCw, Search, ShieldAlert, TriangleAlert, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { MailAvatar } from "@/components/office/mail/mail-avatar";
import { byDay, DayHeading, MailRow } from "@/components/office/mail/mail-row";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { type Draft, type ListFilter as Filter, type ThreadSummary } from "@/lib/office/mail";
import { cn } from "@/lib/utils";

export type ListView<T> = { status: "loading" | "ready" | "error" | "unavailable"; items: T[]; nextCursor: string | null; more: "idle" | "loading" | "error"; partial: boolean };
export const emptyView = <T,>(): ListView<T> => ({ status: "loading", items: [], nextCursor: null, more: "idle", partial: false });

type Props = {
  mode: "threads" | "drafts"; threads: ListView<ThreadSummary>; drafts: ListView<Draft>; search: string; selected: string | null; self?: string; unreadCount?: number;
  onSearch: (value: string) => void; onSelect: (ref: string) => void; onLoadMore: () => void; onRetry: () => void; onRefresh: () => void; onCompose: () => void;
  onFolderPane: () => void; hosted: boolean; folderName: string; filter: Filter; onFilter: (value: Filter) => void;
};

/** All, Unread, Starred and With files, asked of the mailbox (never filtered from the page shown). */
export function MailFilters({ filter, onFilter, className, unreadCount, ids = ["all", "unread", "starred", "files"] }: { filter: Filter; onFilter: (value: Filter) => void; className?: string; unreadCount?: number; ids?: readonly Filter[] }) {
  const t = useTranslations("OfficeMail.list");
  return <ChipRow label={t("show")} labelHidden className={className} chips={ids.map((id) => ({ id,
    label: id === "unread" && unreadCount ? `${t("show_unread")} ${unreadCount}` : t(`show_${id}`),
    active: filter === id, onSelect: () => onFilter(id) }))} />;
}

/** A saved draft in the Drafts view. */
export function DraftRow({ item, selected = false, onSelect }: { item: Draft; selected?: boolean; onSelect: () => void }) {
  const t = useTranslations("OfficeMail"), who = item.to.join(", ");
  return <Button type="button" variant="ghost" onClick={onSelect} aria-current={selected ? "true" : undefined} data-testid="draft-row"
    className={cn("h-auto w-full items-start justify-start gap-3 rounded-none px-4 pt-3 pb-0 text-start font-normal whitespace-normal", selected && "bg-primary/10 hover:bg-primary/10")}>
    <MailAvatar label={item.to[0] || item.subject} />
    <span className="block min-w-0 flex-1 border-b pb-3 [li:last-child_&]:border-0">
      <span className="block truncate text-[15.5px] font-medium">{who || t("list.draftNoRecipient")}</span>
      <span className="block truncate text-[15px]">{item.subject || t("list.noSubject")}</span>
      <span className="block truncate text-sm text-muted-foreground">{item.body}</span>
    </span>
  </Button>;
}

/**
 * The message list: search (debounced, sent to the mailbox's own search), the four chips, then conversations under day headings, with honest loading,
 * empty, failure and partial states, and the Drafts view. Rows come straight from the mailbox page; nothing is filtered locally, so a page is never
 * presented as a complete result.
 */
export function MailList({ mode, threads, drafts, search, selected, self, unreadCount, onSearch, onSelect, onLoadMore, onRetry, onRefresh, onCompose, onFolderPane, hosted, folderName, filter, onFilter }: Props) {
  const t = useTranslations("OfficeMail"), [draft, setDraft] = useState(search);
  const view = mode === "drafts" ? drafts : threads, searching = search.trim().length > 0;
  // Typing searches after a pause; Enter searches at once. The cursor resets in the parent whenever the query changes.
  const settled = useDebouncedValue(draft.trim(), 400), sent = useRef(search);
  useEffect(() => { if (mode === "threads" && settled !== sent.current) { sent.current = settled; onSearch(settled); } }, [settled, mode, onSearch]);
  useEffect(() => { sent.current = search; }, [search]);
  const submit = (value: string) => { sent.current = value; onSearch(value); };

  return <section className="flex min-h-0 flex-1 flex-col" aria-label={t("list.label")} data-testid="list-pane">
    <div className="space-y-3 p-3">
      {/* The folder's name is in the side list; here it is said when the list shows another folder than the first, or when the side list is not there. */}
      <div className={cn("flex items-center gap-2", hosted && "md:sr-only")}>
        <Button type="button" variant="outline" size="icon-responsive" className={hosted ? "md:hidden" : "xl:hidden"} aria-label={t("list.filters")} onClick={onFolderPane}><ListFilter aria-hidden="true" /></Button>
        <h2 className="min-w-0 flex-1 truncate text-lg font-semibold" data-testid="list-title">{folderName}</h2>
        {!hosted && <><Button type="button" variant="ghost" size="icon-responsive" className="xl:hidden" aria-label={t("refresh")} onClick={onRefresh}><RotateCw aria-hidden="true" /></Button>
          <Button type="button" size="responsive" onClick={onCompose} className="xl:hidden"><PenLine aria-hidden="true" /><span className="max-sm:sr-only">{t("compose.new")}</span></Button></>}
      </div>
      {mode === "threads" && <form role="search" onSubmit={(event) => { event.preventDefault(); submit(draft.trim()); }}>
        <InputGroup className="h-11 rounded-2xl shadow-soft">
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput value={draft} onChange={(event) => setDraft(event.target.value)} aria-label={t("search.label")} placeholder={t("search.placeholder")} maxLength={300} />
          {(draft || searching) && <InputGroupAddon align="inline-end"><Button type="button" variant="ghost" size="icon-responsive" className="-mr-2" aria-label={t("search.clear")} onClick={() => { setDraft(""); submit(""); }}><X aria-hidden="true" /></Button></InputGroupAddon>}
        </InputGroup>
      </form>}
      {mode === "threads" && <MailFilters filter={filter} onFilter={onFilter} unreadCount={unreadCount} className="mx-0 px-0" />}
    </div>

    <div className="min-h-0 flex-1 md:overflow-y-auto" data-testid="list-scroll">
      {view.status === "loading" && <ul className="divide-y" aria-busy="true" aria-label={t("list.loading")} role="status">{[0, 1, 2, 3, 4, 5].map((row) => <li key={row} className="flex gap-3 p-3"><Skeleton className="size-11 shrink-0 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-full" /></div></li>)}</ul>}
      {view.status === "unavailable" && <div className="p-4"><EmptyState icon={ShieldAlert} title={t("unavailableTitle")} description={t("unavailable")} solid /></div>}
      {view.status === "error" && <div className="p-4"><Alert variant="destructive" role="alert" data-testid="list-error"><AlertDescription className="flex flex-wrap items-center gap-2">{t("list.failed")}<Button type="button" variant="outline" size="responsive" onClick={onRetry}>{t("retry")}</Button></AlertDescription></Alert></div>}
      {view.status === "ready" && view.items.length === 0 && !view.nextCursor && <div className="p-4" data-testid="list-empty">
        {mode === "drafts" ? <EmptyState illustration="emptyFiles" icon={FileText} title={t("list.emptyDrafts")} solid />
          : searching ? <EmptyState icon={Search} title={t("list.noMatch")} solid action={<Button type="button" variant="outline" size="responsive" onClick={() => { setDraft(""); submit(""); }}>{t("list.clear")}</Button>} />
            : <EmptyState illustration="emptyMessages" icon={InboxIcon} title={t("list.empty")} solid />}</div>}
      {view.status === "ready" && (view.items.length > 0 || view.nextCursor) && <>
        {view.partial && <Alert role="status" className="m-3 w-auto" data-testid="partial-notice"><TriangleAlert aria-hidden="true" /><AlertDescription>{t("list.partial")}</AlertDescription></Alert>}
        <div data-testid="list">
          {mode === "threads" ? byDay(threads.items).map((group, index) => <section key={group.key}>
            <DayHeading day={group.day} date={group.date} first={index === 0} />
            <ul>{group.items.map((item) => <li key={item.ref}><MailRow item={item} self={self} selected={selected === item.ref} onSelect={() => onSelect(item.ref)} /></li>)}</ul>
          </section>) : <ul>{drafts.items.map((item) => <li key={item.ref}><DraftRow item={item} selected={selected === item.ref} onSelect={() => onSelect(item.ref)} /></li>)}</ul>}
        </div>
        {view.more === "error" && <div className="p-3"><Alert variant="destructive" role="alert"><AlertDescription>{t("list.moreFailed")}</AlertDescription></Alert></div>}
        {view.nextCursor && <div className="p-3 text-center"><Button type="button" variant="outline" size="responsive" disabled={view.more === "loading"} onClick={onLoadMore} data-testid="load-more">{view.more === "loading" ? t("list.loadingMore") : t("list.loadMore")}</Button></div>}
      </>}
    </div>
  </section>;
}
