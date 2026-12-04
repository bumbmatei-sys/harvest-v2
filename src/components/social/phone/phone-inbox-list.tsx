/** Derived from Shadcn UI Kit item chat-ui1 (premium), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useState } from "react";
import { CheckCheck, RotateCw, SearchIcon, ShieldAlert, SlidersHorizontal, StarIcon, UserRoundCheck, XIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { joinParts } from "@/lib/social/join";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Badge } from "@/components/ui/badge";
import { memberInitials } from "@/lib/community-members";
import { ChatListRow } from "@/components/chat/chat-list-row";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/empty-state";
import { emptyState, ListNotices, type ListView } from "@/components/social/inbox/inbox-list";
import { accountProblem, type Filters, type InboxFolder, type InboxItem } from "@/lib/social/inbox";
import { platformLabels } from "@/lib/social/labels";


/** The status chips on the phone list (prototype: All, Unread, Unassigned, Resolved); the other folders are in the filter sheet. */
export const phoneStatusFolders = ["all", "unread", "unassigned", "done"] as const satisfies readonly InboxFolder[];
const chip = "inline-flex h-8 items-center whitespace-nowrap rounded-full border px-3 text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground group-data-[state=on]:border-transparent group-data-[state=on]:bg-foreground group-data-[state=on]:text-background";

/** The notes search on phones; it sits in the filter sheet (the list itself follows the prototype: chips, then rows). */
export function PhoneNoteSearch({ search, onSearch }: { search: string; onSearch: (value: string) => void }) {
  const t = useTranslations("SocialInbox");
  const [draft, setDraft] = useState(search);
  return <form role="search" className="min-w-0" onSubmit={(event) => { event.preventDefault(); onSearch(draft.trim()); }}>
    <InputGroup className="h-11 rounded-full">
      <InputGroupAddon><SearchIcon /></InputGroupAddon>
      <InputGroupInput value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={t("search.placeholder")} aria-label={t("search.label")} maxLength={100} className="h-11 text-[13px] md:text-[13px]" />
      {(draft || search) && <InputGroupAddon align="inline-end">
        <InputGroupButton size="icon-sm" className="size-11" aria-label={t("search.clear")} onClick={() => { setDraft(""); onSearch(""); }}><XIcon /></InputGroupButton>
      </InputGroupAddon>}
    </InputGroup>
  </form>;
}

/**
 * The social inbox list on phones, laid out as the founder's prototype (harvest-mobile publish.js inbox()): the phone top bar and page pills give the
 * context, so the page has no visible title. One row of status chips (All, Unread, Unassigned, Resolved) with the round filter button (channels, type,
 * notes search, other folders, labels; a dot while any of them is set), then one shared chat row per conversation: initials, name and time, a
 * two-line preview, a "Network · kind" caption and small markers. Opening a row shows the thread full screen. Inbox settings are in the Settings pop-up.
 */
export function PhoneInboxList({ tenantId, view, filters, search, me, accountCount, onFilters, onSearch, onSelect, onLoadMore, onRetry, onFilterPane }: {
  tenantId: string; view: ListView; filters: Filters; search: string; me: string; accountCount: number | null;
  onFilters: (filters: Filters) => void; onSearch: (value: string) => void; onSelect: (id: string) => void; onLoadMore: () => void; onRetry: () => void; onFilterPane: () => void;
}) {
  const t = useTranslations("SocialInbox"), phone = useTranslations("SocialPhone.inbox"), format = useFormatter();
  const searching = search.trim().length > 0;
  const filtered = filters.folder !== "all" || !!filters.platform || !!filters.account || !!filters.kind || !!filters.label || searching;
  const sheetActive = !(phoneStatusFolders as readonly string[]).includes(filters.folder) || !!filters.platform || !!filters.account || !!filters.kind || !!filters.label || searching;
  const problems = view.channels.filter((channel) => accountProblem(channel) !== null).length;
  const when = (item: InboxItem) => {
    if (!item.activityAt) return null;
    const date = new Date(item.activityAt), today = new Date().toDateString() === date.toDateString();
    return format.dateTime(date, today ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" });
  };

  return (
    <section className="flex w-full min-w-0 flex-col gap-2" aria-label={t("list.label")} data-testid="list-pane">
      <h1 className="sr-only">{searching ? t("search.results") : phone("title")}</h1>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <ToggleGroup type="single" spacing={1} value={(phoneStatusFolders as readonly string[]).includes(filters.folder) ? filters.folder : ""} aria-label={t("status.label")} className="w-max" data-testid="status-chips"
            onValueChange={(value) => { if (value) onFilters({ ...filters, folder: value as InboxFolder }); }}>
            {phoneStatusFolders.map((folder) => <ToggleGroupItem key={folder} value={folder} data-testid={`status-${folder}`} className="group h-11 shrink-0 rounded-full border-0 bg-transparent px-0 shadow-none hover:bg-transparent data-[state=on]:bg-transparent">
              <span className={chip}>{t(`status.${folder}`)}</span></ToggleGroupItem>)}
          </ToggleGroup>
        </div>
        <PhoneRoundButton label={t("filters")} className="relative" onClick={onFilterPane} data-testid="phone-inbox-filters">
          <SlidersHorizontal aria-hidden="true" className="size-[18px]" />
          {sheetActive && <Badge className="absolute top-1.5 right-1.5 size-2 min-w-0 rounded-full p-0" aria-hidden="true" />}
        </PhoneRoundButton>
      </div>
      {searching && <p className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground" data-testid="search-active">
        <SearchIcon className="size-4 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">{joinParts([t("search.results"), search], ": ")}</span>
        <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={t("search.clear")} onClick={() => onSearch("")}><XIcon aria-hidden="true" /></Button></p>}

      <ListNotices tenantId={tenantId} view={view} onRetry={onRetry} />

      {view.status === "loading" && <ul className="divide-y" aria-busy="true" aria-label={t("list.loading")} role="status">{[0, 1, 2, 3, 4].map((row) => <li key={row} className="flex gap-3 py-3"><Skeleton className="size-10 shrink-0 rounded-full" /><div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-4/5" /></div></li>)}</ul>}
      {view.status === "unavailable" && <EmptyState icon={ShieldAlert} title={t("list.unavailableTitle")} description={t("list.unavailable")} solid />}
      {view.status === "error" && <Alert variant="destructive" role="alert" data-testid="list-error"><AlertDescription className="flex flex-wrap items-center gap-2">{t("list.failed")}<Button type="button" variant="outline" size="responsive" onClick={onRetry}><RotateCw aria-hidden="true" />{t("retry")}</Button></AlertDescription></Alert>}
      {view.status === "ready" && view.items.length === 0 && <div data-testid="list-empty">{emptyState({ t, tenantId, accountCount, problems, filtered, searching, pending: view.pending.length > 0, onClear: () => { onSearch(""); onFilters({ folder: "all" }); } })}</div>}
      {view.status === "ready" && view.items.length > 0 && <>
        <ul className="flex flex-col divide-y" data-testid="list">
          {view.items.map((item) => {
            const platform = platformLabels[item.account.platform], kind = t(`kind.${item.kind}`);
            const title = item.title ?? (view.local ? kind : t("row.untitled", { kind }));
            const unreadRow = !item.readInHarvest, mine = item.assigneeId === me, time = when(item);
            return (
              <ChatListRow key={item.id} active={null} onSelect={() => onSelect(item.id)}
                className="-mx-4 px-4 pe-4" buttonClassName="min-h-[4.5rem] items-start gap-3 px-0 py-3" nameClassName={cn("text-sm", unreadRow ? "font-semibold" : "font-medium")}
                buttonProps={{ "data-testid": "row", "data-unread": unreadRow, "data-platform": item.account.platform, "data-kind": item.kind }}
                avatar={<Avatar className="mt-0.5 size-10" aria-hidden="true"><AvatarFallback>{memberInitials(title)}</AvatarFallback></Avatar>}
                name={<><span className="sr-only">{t("row.label", { platform, kind, unread: unreadRow ? "yes" : "no" })} </span>{title}</>}
                time={time && <time dateTime={item.activityAt ?? undefined} className={cn("shrink-0 text-xs tabular-nums", unreadRow ? "text-foreground" : "text-muted-foreground")}>{time}</time>}
                preview={<span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-muted-foreground line-clamp-2 text-[13px] leading-snug">{item.preview ?? (view.local ? t("search.openToRead") : "")}</span>
                  <span className="text-muted-foreground text-xs" aria-hidden="true" data-testid="row-caption">{joinParts([platform, kind])}</span>
                </span>}
                trailing={<span className="ms-auto flex shrink-0 items-center gap-1.5 self-start pt-0.5">
                  {item.assigneeId && <UserRoundCheck className={cn("size-3.5", mine ? "text-primary" : "text-muted-foreground")} role="img" aria-label={mine ? t("row.assignedYou") : t("row.assigned")} data-testid="assigned-marker" />}
                  {item.status === "done" && <CheckCheck className="text-muted-foreground size-3.5" role="img" aria-label={t("row.done")} />}
                  {item.starred && <StarIcon className="text-warning size-3.5 fill-current" role="img" aria-label={t("row.starred")} />}
                  {unreadRow && <Badge className="size-2.5 min-w-0 rounded-full p-0" aria-hidden="true" data-testid="unread-dot" />}
                </span>} />
            );
          })}
        </ul>
        {view.more === "error" && <Alert variant="destructive" role="alert"><AlertDescription>{t("list.moreFailed")}</AlertDescription></Alert>}
        {view.nextCursor && <div className="text-center"><Button type="button" variant="outline" size="responsive" disabled={view.more === "loading"} onClick={onLoadMore} data-testid="load-more">{view.more === "loading" ? t("loadingMore") : t("list.loadMore")}</Button></div>}
        {view.nextCursor && view.retryAfter !== null && <p className="text-muted-foreground text-center text-xs">{t("list.waiting", { seconds: view.retryAfter })}</p>}
      </>}
    </section>
  );
}
