/** Derived from Shadcn UI Kit item chat-ui1 (premium), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useState, type ComponentType } from "react";
import { CheckCheck, RotateCw, SearchIcon, ShieldAlert, SlidersHorizontal, StarIcon, UserRoundCheck, XIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { Avatar, AvatarBadge, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { memberInitials } from "@/lib/community-members";
import { ChatListRow } from "@/components/chat/chat-list-row";
import { SearchableSelect } from "@/components/searchable-select";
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
import { PlatformLogo } from "@/components/social/platform-logo";
import { emptyState, ListNotices, type ListView } from "@/components/social/inbox/inbox-list";
import { accountProblem, type Filters, type InboxAccount, type InboxItem } from "@/lib/social/inbox";
import type { SocialPlatform } from "@/lib/social/platforms";
import { platformLabels } from "@/lib/social/labels";

/** One stable decorative mark component per network, for the channel drop-down's option icons. */
const platformIcons = new Map<SocialPlatform, ComponentType<{ className?: string }>>();
function platformIcon(platform: SocialPlatform) {
  let icon = platformIcons.get(platform);
  if (!icon) {
    const Mark = ({ className }: { className?: string }) => <PlatformLogo platform={platform} colored className={className} />;
    Mark.displayName = `PlatformMark(${platform})`;
    platformIcons.set(platform, icon = Mark);
  }
  return icon;
}

/**
 * The social inbox list on phones (prototype Social inbox): the title and a filter button (folders, accounts, labels, type), the channel drop-down, search,
 * and one shared chat row per conversation (initials with the network badge, name, time, two-line preview, small markers). Opening a row shows
 * the thread full screen. Inbox settings live in the Settings pop-up (Connections).
 */
export function PhoneInboxList({ tenantId, view, filters, search, me, accounts, accountCount, onFilters, onSearch, onSelect, onLoadMore, onRetry, onFilterPane }: {
  tenantId: string; view: ListView; filters: Filters; search: string; me: string; accounts: readonly InboxAccount[]; accountCount: number | null;
  onFilters: (filters: Filters) => void; onSearch: (value: string) => void; onSelect: (id: string) => void; onLoadMore: () => void; onRetry: () => void; onFilterPane: () => void;
}) {
  const t = useTranslations("SocialInbox"), phone = useTranslations("SocialPhone.inbox"), format = useFormatter();
  const [draft, setDraft] = useState(search);
  const searching = search.trim().length > 0;
  const filtered = filters.folder !== "all" || !!filters.platform || !!filters.account || !!filters.kind || !!filters.label || searching;
  const problems = view.channels.filter((channel) => accountProblem(channel) !== null).length;
  const when = (item: InboxItem) => {
    if (!item.activityAt) return null;
    const date = new Date(item.activityAt), today = new Date().toDateString() === date.toDateString();
    return format.dateTime(date, today ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" });
  };

  return (
    <section className="flex w-full min-w-0 flex-col gap-3" aria-label={t("list.label")} data-testid="list-pane">
      <header className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 truncate text-[22px] font-semibold tracking-tight">{searching ? t("search.results") : phone("title")}</h1>
        <Button variant="outline" size="icon" className="relative size-11 shrink-0 rounded-full" aria-label={t("filters")} onClick={onFilterPane} data-testid="phone-inbox-filters">
          <SlidersHorizontal aria-hidden="true" />
          {(filters.folder !== "all" || filters.account || filters.kind || filters.label) && <Badge className="absolute top-1.5 right-1.5 size-2 min-w-0 rounded-full p-0" aria-hidden="true" />}
        </Button>
      </header>

      {/* Channel drop-down (select14, the shared SearchableSelect): All channels, then each connected account with its network mark, so any number of
          accounts fits without a scrolling pill bar. */}
      {accounts.length > 0 && <SearchableSelect className="w-full rounded-full" value={filters.account ?? (filters.platform && `network:${filters.platform}`)} ariaLabel={phone("channels")}
        onChange={(value) => onFilters({ ...filters, ...(value?.startsWith("network:") ? { platform: filters.platform, account: undefined } : { platform: undefined, account: value }) })}
        options={[
          // A network chosen in the filter sheet (or on desktop) without one account stays visible as its own entry.
          ...(filters.platform && !filters.account ? [{ value: `network:${filters.platform}`, label: platformLabels[filters.platform], icon: platformIcon(filters.platform) }] : []),
          ...accounts.map((account) => ({ value: account.id, label: account.displayName ?? platformLabels[account.platform], icon: platformIcon(account.platform) })),
        ]}
        allLabel={phone("allChannels")} placeholder={phone("allChannels")} searchLabel={phone("searchChannels")} emptyLabel={phone("noChannels")} />}

      <form role="search" className="min-w-0" onSubmit={(event) => { event.preventDefault(); onSearch(draft.trim()); }}>
        <InputGroup className="h-11 rounded-full">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t("search.placeholder")}
            aria-label={t("search.label")}
            maxLength={100}
            className="h-11 text-[13px] md:text-[13px]"
          />
          {(draft || searching) && <InputGroupAddon align="inline-end">
            <InputGroupButton size="icon-sm" className="size-11" aria-label={t("search.clear")} onClick={() => { setDraft(""); onSearch(""); }}><XIcon /></InputGroupButton>
          </InputGroupAddon>}
        </InputGroup>
      </form>

      <ListNotices tenantId={tenantId} view={view} onRetry={onRetry} />

      {view.status === "loading" && <ul className="divide-y" aria-busy="true" aria-label={t("list.loading")} role="status">{[0, 1, 2, 3, 4].map((row) => <li key={row} className="flex gap-3 py-3"><Skeleton className="size-10 shrink-0 rounded-full" /><div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-4/5" /></div></li>)}</ul>}
      {view.status === "unavailable" && <EmptyState icon={ShieldAlert} title={t("list.unavailableTitle")} description={t("list.unavailable")} solid />}
      {view.status === "error" && <Alert variant="destructive" role="alert" data-testid="list-error"><AlertDescription className="flex flex-wrap items-center gap-2">{t("list.failed")}<Button type="button" variant="outline" size="responsive" onClick={onRetry}><RotateCw aria-hidden="true" />{t("retry")}</Button></AlertDescription></Alert>}
      {view.status === "ready" && view.items.length === 0 && <div data-testid="list-empty">{emptyState({ t, tenantId, accountCount, problems, filtered, searching, pending: view.pending.length > 0, onClear: () => { setDraft(""); onSearch(""); onFilters({ folder: "all" }); } })}</div>}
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
                avatar={<Avatar className="mt-0.5 size-10 overflow-visible" aria-hidden="true">
                  <AvatarFallback>{memberInitials(title)}</AvatarFallback>
                  <AvatarBadge className="-right-1 -bottom-1 bg-background ring-background group-data-[size=default]/avatar:size-5 group-data-[size=default]/avatar:[&>svg]:size-3.5"><PlatformLogo platform={item.account.platform} colored className="size-3.5" /></AvatarBadge>
                </Avatar>}
                name={<><span className="sr-only">{t("row.label", { platform, kind, unread: unreadRow ? "yes" : "no" })} </span>{title}</>}
                time={time && <time dateTime={item.activityAt ?? undefined} className={cn("shrink-0 text-xs tabular-nums", unreadRow ? "text-foreground" : "text-muted-foreground")}>{time}</time>}
                preview={<span className="text-muted-foreground line-clamp-2 min-w-0 flex-1 text-[13px] leading-snug">{item.preview ?? (view.local ? t("search.openToRead") : "")}</span>}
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
