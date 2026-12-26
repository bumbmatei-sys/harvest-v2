/** Harvest-owned: no kit code of its own. It composes the shared PhoneListHead with the button-group15 PhoneRoundButton, the tables12 search InputGroup and the mail rows, arranged to the founder-approved email drawing (23 Dec 2026); notes in docs/ui-sources.md. */
"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { useScrollChrome } from "@/components/phone-nav/scroll-chrome";
import { useBackLayer } from "@/hooks/use-back-layer";
import { MailActions, type MailActionSet } from "@/components/office/mail/mail-actions";
import { Archive, ArrowLeft, FileText, Inbox as InboxIcon, Mail, MailOpen, Menu, PenLine, RotateCw, Search, ShieldAlert, TriangleAlert, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/empty-state";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { byDay, DayHeading, PhoneMailRow } from "@/components/office/mail/mail-row";
import { SwipeRow } from "@/components/office/mail/swipe-row";
import { DraftRow, MailFilters, type ListView } from "@/components/office/mail/mail-list";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { type Draft, type ListFilter, type ThreadSummary } from "@/lib/office/mail";
import { cn } from "@/lib/utils";

const never = () => () => {};

type Props = {
  mode: "threads" | "drafts"; threads: ListView<ThreadSummary>; drafts: ListView<Draft>; search: string; folderName: string; self?: string; unreadCount?: number; inbox: boolean;
  onSearch: (value: string) => void; onSelect: (ref: string) => void; onLoadMore: () => void; onRetry: () => void; onCompose: () => void; onFolderPane: () => void; filter: ListFilter; onFilter: (value: ListFilter) => void;
  /** Swipe actions, where the mailbox can do them. */
  onArchive?: (ref: string) => void; onToggleRead?: (item: ThreadSummary) => void;
  tenantId: string; onStar?: (item: ThreadSummary) => void;
  /** The drawer of a held row. */
  actionsFor: (item: ThreadSummary) => MailActionSet;
};

/**
 * The message list on phones: the shared PhoneListHead with the search box and the round More (folders) button, the chips, then conversations under day
 * headings. Swipe a row left to archive it and right to mark it read or unread; both are also in the open conversation. The search works as on desktop
 * (sent to the mailbox's own search after a pause, never filtered locally).
 */
export function PhoneMailList({ mode, threads, drafts, search, folderName, self, unreadCount, inbox, onSearch, onSelect, onLoadMore, onRetry, onCompose, onFolderPane, filter, onFilter, onArchive, onToggleRead, tenantId, onStar, actionsFor }: Props) {
  const t = useTranslations("OfficeMail");
  const view = mode === "drafts" ? drafts : threads, searching = search.trim().length > 0;
  const [draft, setDraft] = useState(search);
  const settled = useDebouncedValue(draft.trim(), 400), sent = useRef(search);
  useEffect(() => { if (mode === "threads" && settled !== sent.current) { sent.current = settled; onSearch(settled); } }, [settled, mode, onSearch]);
  useEffect(() => { sent.current = search; }, [search]);
  const submit = (value: string) => { sent.current = value; onSearch(value); };
  const clear = () => { setDraft(""); submit(""); };
  const loaded = view.items.length;
  const [seeking, setSeeking] = useState(searching), field = useRef<HTMLInputElement>(null), [held, setHeld] = useState<string | null>(null), [menu, setMenu] = useState(false);
  const heldItem = threads.items.find((item) => item.ref === held);
  const { hidden } = useScrollChrome();
  // Focus inside the tap, so a phone opens its keyboard.
  const seek = () => { flushSync(() => setSeeking(true)); field.current?.focus(); };
  const leave = () => { setSeeking(false); clear(); };
  // Back closes the search before it leaves the page.
  useBackLayer({ open: seeking, onOpenChange: (open) => { if (!open) leave(); } });
  const unreadOn = filter === "unread";
  // With the app's header above, the folder is its title; only a shell without it needs a title row here.
  const headed = useSyncExternalStore(never, () => document.querySelector("[data-phone-header-row]") !== null, () => false);
  return <PhoneListHead className="flex w-full min-w-0 flex-col gap-2" aria-label={t("list.label")} role="region" data-testid="list-pane">
    {seeking && mode === "threads" ? <form id="phone-mail-search" role="search" {...phoneListSlot("lead")} className="col-span-2 flex items-center gap-1" onSubmit={(event) => { event.preventDefault(); submit(draft.trim()); field.current?.blur(); }}>
      <PhoneRoundButton label={t("search.back")} onClick={leave} data-testid="phone-search-back"><ArrowLeft aria-hidden="true" className="size-5" /></PhoneRoundButton>
      <InputGroup className="h-11 flex-1 rounded-2xl">
        <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput ref={field} type="search" value={draft} onChange={(event) => setDraft(event.target.value)} aria-label={t("search.label")} placeholder={t("search.placeholder")} maxLength={300} className="h-11" />
        {(draft || searching) && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-sm" className="size-11" aria-label={t("search.clear")} onClick={() => { clear(); field.current?.focus(); }} data-testid="phone-search-clear"><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
      </InputGroup>
    </form> : <>
      {headed ? <button type="button" className="hidden" onClick={onCompose} data-testid="compose-new">{t("compose.new")}</button> : <>
        <div {...phoneListSlot("lead")} className="flex min-w-0 items-center gap-1">
          <PhoneRoundButton label={t("folderPicker", { name: folderName })} aria-haspopup="dialog" onClick={onFolderPane} data-testid="phone-folder-picker"><Menu aria-hidden="true" className="size-5" /></PhoneRoundButton>
          <h2 className="min-w-0 truncate text-lg font-semibold" data-testid="list-title">{folderName}</h2>
        </div>
        <div data-list-actions {...phoneListSlot("actions")} className="flex items-center">
          <PhoneRoundButton label={t("compose.new")} onClick={onCompose} data-testid="compose-new"><PenLine aria-hidden="true" className="size-5" /></PhoneRoundButton>
        </div>
      </>}
      {mode === "threads" && <div {...phoneListSlot("chips")} className="min-w-0"><MailFilters filter={filter} onFilter={onFilter} ids={["all", "starred", "files"]} className="mx-0 px-0" /></div>}
    </>}
    <p data-phone-count {...phoneListSlot("count")} className="sr-only">
      {view.status === "ready" && <>{t(mode === "drafts" ? "list.phoneCountDrafts" : "list.phoneCount", { count: loaded, more: view.nextCursor ? "more" : "all" })}</>}
    </p>

    {view.status === "loading" && <ul className="divide-y" aria-busy="true" aria-label={t("list.loading")} role="status">{[0, 1, 2, 3, 4].map((row) => <li key={row} className="flex gap-3 py-3"><Skeleton className="size-11 shrink-0 rounded-full" /><div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-4/5" /></div></li>)}</ul>}
    {view.status === "unavailable" && <EmptyState icon={ShieldAlert} title={t("unavailableTitle")} description={t("unavailable")} solid />}
    {view.status === "error" && <Alert variant="destructive" role="alert" data-testid="list-error"><AlertDescription className="flex flex-wrap items-center gap-2">{t("list.failed")}<Button type="button" variant="outline" size="responsive" onClick={onRetry}><RotateCw aria-hidden="true" />{t("retry")}</Button></AlertDescription></Alert>}
    {view.status === "ready" && view.items.length === 0 && !view.nextCursor && <div data-testid="list-empty">
      {mode === "drafts" ? <EmptyState illustration="emptyFiles" icon={FileText} title={t("list.emptyDrafts")} solid />
        : searching ? <EmptyState icon={Search} title={t("list.noMatch")} solid action={<Button type="button" variant="outline" size="responsive" onClick={clear}>{t("list.clear")}</Button>} />
          : <EmptyState illustration="emptyMessages" icon={InboxIcon} title={t("list.empty")} solid />}</div>}
    {view.status === "ready" && (view.items.length > 0 || view.nextCursor) && <>
      {view.partial && <div className="pb-4"><Alert role="status" data-testid="partial-notice"><TriangleAlert aria-hidden="true" /><AlertDescription>{t("list.partial")}</AlertDescription></Alert></div>}
      <div className={cn("-mx-4 -mt-2", !view.nextCursor && "pb-16")} data-testid="list">
        {mode === "threads" ? byDay(threads.items).map((group, index) => <section key={group.key}>
          <DayHeading day={group.day} date={group.date} first={index === 0} />
          <ul>{group.items.map((item) => <li key={item.ref}>
            <SwipeRow onHold={() => { setHeld(item.ref); setMenu(true); }} left={onArchive && { label: t("list.archive"), icon: <Archive className="size-5" />, run: () => onArchive(item.ref), className: "bg-success text-background" }}
              right={onToggleRead && { label: item.unread ? t("thread.markRead") : t("thread.markUnread"), icon: item.unread ? <MailOpen className="size-5" /> : <Mail className="size-5" />, run: () => onToggleRead(item), className: "bg-primary text-primary-foreground" }}>
              <PhoneMailRow item={item} self={self} onSelect={() => onSelect(item.ref)} onStar={onStar && (() => onStar(item))} />
            </SwipeRow></li>)}</ul>
        </section>) : <ul>{drafts.items.map((item) => <li key={item.ref}><DraftRow item={item} onSelect={() => onSelect(item.ref)} /></li>)}</ul>}
      </div>
      {view.more === "error" && <Alert variant="destructive" role="alert"><AlertDescription>{t("list.moreFailed")}</AlertDescription></Alert>}
      {view.nextCursor && <div className="-mx-4 pb-16"><Button type="button" variant="ghost" size="responsive" className="h-12 w-full rounded-none text-muted-foreground" disabled={view.more === "loading"} onClick={onLoadMore} data-testid="load-more">{view.more === "loading" ? t("list.loadingMore") : t("list.loadMore")}</Button></div>}
    </>}
    {mode === "threads" && !seeking && <div className={cn("pointer-events-none fixed inset-x-4 bottom-[calc(88px+env(safe-area-inset-bottom))] z-20 flex items-center justify-between transition-[translate,opacity] duration-200 motion-reduce:transition-none", hidden && "translate-y-40 opacity-0")}
      data-scroll-chrome="own" data-density="comfortable" inert={hidden} data-testid="list-float">
      {inbox && (unreadCount || unreadOn) ? <Button type="button" variant={unreadOn ? "default" : "outline"} className={cn("pointer-events-auto h-11 rounded-full px-4 shadow-soft", !unreadOn && "bg-card dark:bg-card")} aria-pressed={unreadOn} onClick={() => onFilter(unreadOn ? "all" : "unread")} data-testid="unread-pill">
        {t("list.show_unread")}{unreadCount ? ` ${unreadCount}` : ""}</Button> : <span />}
      <Button type="button" variant="outline" size="icon" className="pointer-events-auto size-11 rounded-full bg-card shadow-soft dark:bg-card" aria-label={t("search.label")} onClick={seek} data-testid="phone-search-open"><Search aria-hidden="true" className="size-5" /></Button>
    </div>}
    {/* Kept after the menu closes: the person picker it opens lives here. */}
    {heldItem && <MailActions tenantId={tenantId} title={heldItem.subject || t("list.noSubject")} actions={actionsFor(heldItem)} open={menu} onOpenChange={setMenu} />}
  </PhoneListHead>;
}
