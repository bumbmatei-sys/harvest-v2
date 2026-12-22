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
import { accountProblem, type Filters, type InboxItem } from "@/lib/social/inbox";
import type { SocialPlatform } from "@/lib/social/platforms";
import { harvestHref, type HarvestRow } from "@/lib/harvest-inbox";
import { useRouter } from "next/navigation";
import { platformLabels } from "@/lib/social/labels";



/** Whole calendar days between a moment and now, in the viewer's time zone. */
function daysAgo(date: Date) {
  const day = (value: Date) => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
  return Math.round((day(new Date()) - day(date)) / 86_400_000);
}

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
 * one-line preview, the network and small markers. Opening a row shows the thread full screen. Inbox settings are in the Settings pop-up.
 */
export function PhoneInboxList({ tenantId, view, filters, search, me, accountCount, platforms, harvest, harvestOnly, onHarvestOnly, settingsHref, onFilters, onSearch, onSelect, onLoadMore, onRetry, onFilterPane, onMarkAllRead }: {
  tenantId: string; view: ListView; filters: Filters; search: string; me: string; accountCount: number | null;
  /** The networks the ministry has connected (one chip each); empty until the sidebar answers. */
  platforms: readonly SocialPlatform[];
  /** The member's community conversations (the Harvest chip); null when they may not read them. */
  harvest: readonly HarvestRow[] | null; harvestOnly: boolean; onHarvestOnly: (on: boolean) => void; settingsHref: string;
  onFilters: (filters: Filters) => void; onSearch: (value: string) => void; onSelect: (id: string) => void; onLoadMore: () => void; onRetry: () => void; onFilterPane: () => void; onMarkAllRead: () => void;
}) {
  const t = useTranslations("SocialInbox"), phone = useTranslations("SocialPhone.inbox"), format = useFormatter(), router = useRouter();
  const searching = search.trim().length > 0;
  const filtered = filters.folder !== "all" || !!filters.platform || !!filters.account || !!filters.kind || !!filters.label || searching;
  const sheetActive = !["all", "unread"].includes(filters.folder) || !!filters.account || !!filters.kind || !!filters.label || searching;
  const problems = view.channels.filter((channel) => accountProblem(channel) !== null).length;
  // The reference's time column: the time today, "Yesterday", the weekday within the last week, else the day and month.
  const stamp = (at: string) => {
    const date = new Date(at), age = daysAgo(date);
    if (age === 1) return phone("yesterday");
    return format.dateTime(date, age <= 0 ? { hour: "numeric", minute: "2-digit" } : age < 7 ? { weekday: "long" } : { month: "short", day: "numeric" });
  };
  const chips: Chip[] = [
    { id: "all", label: t("status.all"), active: !harvestOnly && filters.folder === "all" && !filters.platform && !filters.account, onSelect: () => onFilters({ folder: "all" }) },
    { id: "unread", label: t("status.unread"), active: !harvestOnly && filters.folder === "unread" && !filters.platform, onSelect: () => onFilters({ folder: "unread" }) },
    ...platforms.map((platform): Chip => ({ id: platform, label: platformLabels[platform], active: !harvestOnly && filters.platform === platform && !filters.account, onSelect: () => onFilters({ folder: "all", platform }) })),
    ...(harvest?.length ? [{ id: "harvest", label: phone("harvest"), active: harvestOnly, onSelect: () => onHarvestOnly(true) } satisfies Chip] : []),
  ];
  const actions: PhoneAction[] = [
    { id: "filters", label: t("filters"), icon: SlidersHorizontal, onSelect: onFilterPane, checked: sheetActive || undefined },
    { id: "settings", label: phone("settings"), icon: Settings2, href: settingsHref },
  ];
  const heading = harvestOnly ? phone("harvest") : filters.platform ? platformLabels[filters.platform] : filters.folder === "unread" ? t("status.unread") : phone("primary");
  // Harvest rows join the list under All and Unread (not under a network, a search or the other filters) and are the whole list under the Harvest chip.
  const joins = !!harvest && !harvestOnly && !searching && !filters.platform && !filters.account && !filters.kind && !filters.label && (filters.folder === "all" || filters.folder === "unread");
  const community = (harvestOnly ? harvest ?? [] : joins ? (harvest ?? []).filter((row) => filters.folder === "all" || row.unread > 0) : []);
  type Entry = { type: "social"; item: InboxItem; at: number } | { type: "harvest"; row: HarvestRow; at: number };
  const entries: Entry[] = [
    ...(harvestOnly ? [] : view.status === "ready" ? view.items.map((item): Entry => ({ type: "social", item, at: Date.parse(item.activityAt ?? "") || 0 })) : []),
    ...community.map((row): Entry => ({ type: "harvest", row, at: Date.parse(row.at ?? "") || 0 })),
  ].sort((a, b) => b.at - a.at);
  const unreadLoaded = (!harvestOnly && view.items.some((item) => !item.readInHarvest)) || community.some((row) => row.unread > 0);

  const socialRow = (item: InboxItem) => {
            const platform = platformLabels[item.account.platform], kind = t(`kind.${item.kind}`);
            const title = item.title ?? (view.local ? kind : t("row.untitled", { kind }));
            const unreadRow = !item.readInHarvest, mine = item.assigneeId === me, time = item.activityAt ? stamp(item.activityAt) : null;
            return (
              <ChatListRow key={item.id} active={null} onSelect={() => onSelect(item.id)}
                className="pe-0" buttonClassName="min-h-14 items-start gap-3 px-0 py-2" nameClassName="text-sm font-medium"
                buttonProps={{ "data-testid": "row", "data-unread": unreadRow, "data-platform": item.account.platform, "data-kind": item.kind }}
                avatar={<Avatar className="mt-0.5 size-8" aria-hidden="true" data-avatar-tone={avatarTone(item.id)}><AvatarFallback className="bg-transparent text-xs text-foreground">{memberInitials(title)}</AvatarFallback></Avatar>}
                name={<><span className="sr-only">{t("row.label", { platform, kind, unread: unreadRow ? "yes" : "no" })} </span>{title}</>}
                time={time && <time dateTime={item.activityAt ?? undefined} className="text-muted-foreground shrink-0 text-xs tabular-nums">{time}</time>}
                preview={<span className="min-w-0 flex-1 text-muted-foreground truncate text-xs leading-snug">{item.preview ?? (view.local ? t("search.openToRead") : "")}</span>}
                trailing={<span className="ms-auto flex shrink-0 items-center gap-1.5 self-start pt-0.5">
                  {item.assigneeId && <UserRoundCheck className={cn("size-3.5", mine ? "text-primary" : "text-muted-foreground")} role="img" aria-label={mine ? t("row.assignedYou") : t("row.assigned")} data-testid="assigned-marker" />}
                  {item.status === "done" && <CheckCheck className="text-muted-foreground size-3.5" role="img" aria-label={t("row.done")} />}
                  {item.starred && <StarIcon className="text-warning size-3.5 fill-current" role="img" aria-label={t("row.starred")} />}
                  {unreadRow
                    ? <Badge variant="secondary" className="h-5 rounded-full border-0 bg-[color:var(--hv-filter-on)] px-2 text-xs font-medium text-[color:color-mix(in_srgb,var(--primary)_45%,var(--foreground))]" data-testid="unread-dot" aria-hidden="true">{platform}</Badge>
                    : <span className="text-muted-foreground text-xs" aria-hidden="true" data-testid="row-caption">{platform}</span>}
                </span>} />
            );
  };
  const harvestRow = (row: HarvestRow) => {
    const unreadRow = row.unread > 0, title = row.title || phone("formerMember"), time = row.at ? stamp(row.at) : null;
    return (
      <ChatListRow key={row.key} active={null} onSelect={() => router.push(harvestHref(row))}
        className="pe-0" buttonClassName="min-h-14 items-start gap-3 px-0 py-2" nameClassName="text-sm font-medium"
        buttonProps={{ "data-testid": "row", "data-unread": unreadRow, "data-platform": "harvest", "data-kind": row.kind }}
        avatar={<Avatar className="mt-0.5 size-8" aria-hidden="true" data-avatar-tone={avatarTone(row.key)}><AvatarFallback className="bg-transparent text-xs text-foreground">{memberInitials(title.replace(/^#/, ""))}</AvatarFallback></Avatar>}
        name={<><span className="sr-only">{phone("harvestRowLabel", { community: row.communityName })} </span>{title}</>}
        time={time && <time dateTime={row.at ?? undefined} className="text-muted-foreground shrink-0 text-xs tabular-nums">{time}</time>}
        preview={<span className="min-w-0 flex-1 text-muted-foreground truncate text-xs leading-snug">{row.preview ?? phone("channelUnread", { count: row.unread, community: row.communityName })}</span>}
        trailing={<span className="ms-auto flex shrink-0 items-center gap-1.5 self-start pt-0.5">
          {unreadRow
            ? <Badge variant="secondary" className="h-5 rounded-full border-0 bg-[color:var(--hv-filter-on)] px-2 text-xs font-medium text-[color:color-mix(in_srgb,var(--primary)_45%,var(--foreground))]" data-testid="unread-dot" aria-hidden="true">{phone("harvest")}</Badge>
            : <span className="text-muted-foreground text-xs" aria-hidden="true" data-testid="row-caption">{phone("harvest")}</span>}
        </span>} />
    );
  };
  return (
    <section className="w-full min-w-0" aria-label={t("list.label")} data-testid="list-pane"><PhoneListHead className="flex w-full min-w-0 flex-col gap-2">
      <h1 className="sr-only">{searching ? t("search.results") : phone("title")}</h1>
      <PhoneNoteSearch key={search} search={search} onSearch={onSearch} />
      <div {...phoneListSlot("actions")} className="flex shrink-0 items-center"><PhoneMoreSheet title={phone("title")} actions={actions} /></div>
      <div {...phoneListSlot("chips")} className="min-w-0" data-testid="status-chips">
        <ChipRow label={t("status.label")} labelHidden chips={chips} className="mx-0 px-0" />
      </div>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold">{heading}</h2>
        <Button type="button" variant="ghost" size="sm" className="text-muted-foreground h-11 px-3 text-[13px] font-normal" disabled={!unreadLoaded} onClick={onMarkAllRead} data-testid="mark-all-read">{phone("markAllRead")}</Button>
      </div>
      {searching && <p className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground" data-testid="search-active">
        <SearchIcon className="size-4 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">{joinParts([t("search.results"), search], ": ")}</span>
        <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={t("search.clear")} onClick={() => onSearch("")}><XIcon aria-hidden="true" /></Button></p>}

      {!harvestOnly && <ListNotices tenantId={tenantId} view={view} onRetry={onRetry} />}

      {!harvestOnly && view.status === "loading" && <ul className="divide-y" aria-busy="true" aria-label={t("list.loading")} role="status">{[0, 1, 2, 3, 4].map((row) => <li key={row} className="flex gap-3 py-3"><Skeleton className="size-10 shrink-0 rounded-full" /><div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-4/5" /></div></li>)}</ul>}
      {!harvestOnly && view.status === "unavailable" && <EmptyState icon={ShieldAlert} title={t("list.unavailableTitle")} description={t("list.unavailable")} solid />}
      {!harvestOnly && view.status === "error" && <Alert variant="destructive" role="alert" data-testid="list-error"><AlertDescription className="flex flex-wrap items-center gap-2">{t("list.failed")}<Button type="button" variant="outline" size="responsive" onClick={onRetry}><RotateCw aria-hidden="true" />{t("retry")}</Button></AlertDescription></Alert>}
      {!harvestOnly && view.status === "ready" && entries.length === 0 && <div data-testid="list-empty">{emptyState({ t, tenantId, accountCount, problems, filtered, searching, pending: view.pending.length > 0, onClear: () => { onSearch(""); onFilters({ folder: "all" }); } })}</div>}
      {harvestOnly && entries.length === 0 && <div data-testid="list-empty"><EmptyState icon={SearchIcon} title={phone("harvestEmptyTitle")} description={phone("harvestEmpty")} solid /></div>}
      {(harvestOnly || view.status === "ready") && entries.length > 0 && <>
        <ul className="flex flex-col divide-y" data-testid="list" data-phone-rows="">
          {entries.map((entry) => entry.type === "harvest" ? harvestRow(entry.row) : socialRow(entry.item))}
        </ul>
        {!harvestOnly && view.more === "error" && <Alert variant="destructive" role="alert"><AlertDescription>{t("list.moreFailed")}</AlertDescription></Alert>}
        {!harvestOnly && view.nextCursor && <div className="text-center"><Button type="button" variant="outline" size="responsive" disabled={view.more === "loading"} onClick={onLoadMore} data-testid="load-more">{view.more === "loading" ? t("loadingMore") : t("list.loadMore")}</Button></div>}
        {!harvestOnly && view.nextCursor && view.retryAfter !== null && <p className="text-muted-foreground text-center text-xs">{t("list.waiting", { seconds: view.retryAfter })}</p>}
      </>}
    </PhoneListHead></section>
  );
}
