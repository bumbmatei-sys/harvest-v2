/** Derived from Shadcn UI Kit item chat-ui1 (premium), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useState } from "react";
import { CheckCheck, RotateCw, SearchIcon, Settings2, ShieldAlert, SlidersHorizontal, StarIcon, UserRoundCheck, XIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { joinParts } from "@/lib/social/join";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ChipRow, type Chip } from "@/components/discover/discover-chips";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneMoreSheet, type PhoneAction } from "@/components/phone-nav/phone-more-sheet";
import { Badge } from "@/components/ui/badge";
import { avatarTone } from "@/lib/avatar-tone";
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
import type { SocialPlatform } from "@/lib/social/platforms";
import { platformLabels } from "@/lib/social/labels";



/** The notes search on phones; it sits in the filter sheet (the list itself follows the prototype: chips, then rows). */
export function PhoneNoteSearch({ search, onSearch }: { search: string; onSearch: (value: string) => void }) {
  const t = useTranslations("SocialInbox");
  const [draft, setDraft] = useState(search);
  return <form role="search" {...phoneListSlot("lead")} className="min-w-0" onSubmit={(event) => { event.preventDefault(); onSearch(draft.trim()); }}>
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
export function PhoneInboxList({ tenantId, view, filters, search, me, accountCount, platforms, harvestHref, settingsHref, onFilters, onSearch, onSelect, onLoadMore, onRetry, onFilterPane, onMarkAllRead }: {
  tenantId: string; view: ListView; filters: Filters; search: string; me: string; accountCount: number | null;
  /** The networks the ministry has connected (one chip each); empty until the sidebar answers. */
  platforms: readonly SocialPlatform[];
  /** The community chat and private messages (the Harvest chip); null when the member may not read communities. */
  harvestHref: string | null; settingsHref: string;
  onFilters: (filters: Filters) => void; onSearch: (value: string) => void; onSelect: (id: string) => void; onLoadMore: () => void; onRetry: () => void; onFilterPane: () => void; onMarkAllRead: () => void;
}) {
  const t = useTranslations("SocialInbox"), phone = useTranslations("SocialPhone.inbox"), format = useFormatter();
  const searching = search.trim().length > 0;
  const filtered = filters.folder !== "all" || !!filters.platform || !!filters.account || !!filters.kind || !!filters.label || searching;
  const sheetActive = !["all", "unread"].includes(filters.folder) || !!filters.account || !!filters.kind || !!filters.label || searching;
  const problems = view.channels.filter((channel) => accountProblem(channel) !== null).length;
  const when = (item: InboxItem) => {
    if (!item.activityAt) return null;
    const date = new Date(item.activityAt), today = new Date().toDateString() === date.toDateString();
    return format.dateTime(date, today ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" });
  };
  const chips: Chip[] = [
    { id: "all", label: t("status.all"), active: filters.folder === "all" && !filters.platform && !filters.account, onSelect: () => onFilters({ folder: "all" }) },
    { id: "unread", label: t("status.unread"), active: filters.folder === "unread" && !filters.platform, onSelect: () => onFilters({ folder: "unread" }) },
    ...platforms.map((platform): Chip => ({ id: platform, label: platformLabels[platform], active: filters.platform === platform && !filters.account, onSelect: () => onFilters({ folder: "all", platform }) })),
    ...(harvestHref ? [{ id: "harvest", label: phone("harvest"), active: false, href: harvestHref } satisfies Chip] : []),
  ];
  const actions: PhoneAction[] = [
    { id: "filters", label: t("filters"), icon: SlidersHorizontal, onSelect: onFilterPane, checked: sheetActive || undefined },
    { id: "settings", label: phone("settings"), icon: Settings2, href: settingsHref },
  ];
  const heading = filters.platform ? platformLabels[filters.platform] : filters.folder === "unread" ? t("status.unread") : phone("primary");
  const unreadLoaded = view.items.some((item) => !item.readInHarvest);

  return (
    <section className="w-full min-w-0" aria-label={t("list.label")} data-testid="list-pane"><PhoneListHead className="flex w-full min-w-0 flex-col gap-2">
      <h1 className="sr-only">{searching ? t("search.results") : phone("title")}</h1>
      <PhoneNoteSearch key={search} search={search} onSearch={onSearch} />
      <div {...phoneListSlot("actions")} className="flex shrink-0 items-center"><PhoneMoreSheet title={phone("title")} actions={actions} /></div>
      <div {...phoneListSlot("chips")} className="min-w-0" data-testid="status-chips">
        <ChipRow label={t("status.label")} labelHidden chips={chips} className="mx-0 px-0" />
      </div>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold">{heading}</h2>
        <Button type="button" variant="ghost" size="sm" className="h-11 px-3 text-[13px]" disabled={!unreadLoaded} onClick={onMarkAllRead} data-testid="mark-all-read">{phone("markAllRead")}</Button>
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
        <ul className="flex flex-col divide-y" data-testid="list" data-phone-rows="">
          {view.items.map((item) => {
            const platform = platformLabels[item.account.platform], kind = t(`kind.${item.kind}`);
            const title = item.title ?? (view.local ? kind : t("row.untitled", { kind }));
            const unreadRow = !item.readInHarvest, mine = item.assigneeId === me, time = when(item);
            return (
              <ChatListRow key={item.id} active={null} onSelect={() => onSelect(item.id)}
                className="pe-0" buttonClassName="min-h-[4.5rem] items-start gap-3 px-0 py-3" nameClassName={cn("text-sm", unreadRow ? "font-semibold" : "font-medium")}
                buttonProps={{ "data-testid": "row", "data-unread": unreadRow, "data-platform": item.account.platform, "data-kind": item.kind }}
                avatar={<Avatar className="mt-0.5 size-10" aria-hidden="true" data-avatar-tone={avatarTone(item.id)}><AvatarFallback className="bg-transparent text-xs text-foreground">{memberInitials(title)}</AvatarFallback></Avatar>}
                name={<><span className="sr-only">{t("row.label", { platform, kind, unread: unreadRow ? "yes" : "no" })} </span>{title}</>}
                time={time && <time dateTime={item.activityAt ?? undefined} className={cn("shrink-0 text-xs tabular-nums", unreadRow ? "text-foreground" : "text-muted-foreground")}>{time}</time>}
                preview={<span className="min-w-0 flex-1 text-muted-foreground line-clamp-2 text-[13px] leading-snug">{item.preview ?? (view.local ? t("search.openToRead") : "")}</span>}
                trailing={<span className="ms-auto flex shrink-0 items-center gap-1.5 self-start pt-0.5">
                  {item.assigneeId && <UserRoundCheck className={cn("size-3.5", mine ? "text-primary" : "text-muted-foreground")} role="img" aria-label={mine ? t("row.assignedYou") : t("row.assigned")} data-testid="assigned-marker" />}
                  {item.status === "done" && <CheckCheck className="text-muted-foreground size-3.5" role="img" aria-label={t("row.done")} />}
                  {item.starred && <StarIcon className="text-warning size-3.5 fill-current" role="img" aria-label={t("row.starred")} />}
                  {unreadRow
                    ? <Badge variant="secondary" className="h-5 rounded-full px-2 text-xs" data-testid="unread-dot" aria-hidden="true">{platform}</Badge>
                    : <span className="text-muted-foreground text-xs" aria-hidden="true" data-testid="row-caption">{platform}</span>}
                </span>} />
            );
          })}
        </ul>
        {view.more === "error" && <Alert variant="destructive" role="alert"><AlertDescription>{t("list.moreFailed")}</AlertDescription></Alert>}
        {view.nextCursor && <div className="text-center"><Button type="button" variant="outline" size="responsive" disabled={view.more === "loading"} onClick={onLoadMore} data-testid="load-more">{view.more === "loading" ? t("loadingMore") : t("list.loadMore")}</Button></div>}
        {view.nextCursor && view.retryAfter !== null && <p className="text-muted-foreground text-center text-xs">{t("list.waiting", { seconds: view.retryAfter })}</p>}
      </>}
    </PhoneListHead></section>
  );
}
