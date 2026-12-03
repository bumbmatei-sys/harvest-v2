/** Derived from Shadcn UI Kit item chat-ui1 (premium), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { useState } from "react";
import { RotateCw, SearchIcon, Settings2, ShieldAlert, SlidersHorizontal, StarIcon, XIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import {
  Avatar,
  AvatarBadge,
  AvatarFallback,
} from "@/components/ui/avatar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { PlatformLogo } from "@/components/social/platform-logo";
import { emptyState, ListNotices, type ListView } from "@/components/social/inbox/inbox-list";
import { accountProblem, tabFolders, typeFilters, type Filters, type InboxItem } from "@/lib/social/inbox";
import type { InboxKind } from "@/lib/social/platforms";
import { platformLabels } from "@/lib/social/labels";

const initials = (name: string) =>
  name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

/**
 * The social inbox list on phones (prototype Social inbox): the title with the unread count and a filter button, the folder chips, search, and one row
 * per conversation (initials, name, time, preview, "platform · kind", unread dot, assigned, done and starred markers). Opening a row shows the thread
 * full screen.
 */
export function PhoneInboxList({ tenantId, view, filters, search, me, unread, accountCount, settingsHref, onFilters, onSearch, onSelect, onLoadMore, onRetry, onFilterPane }: {
  settingsHref: string; tenantId: string; view: ListView; filters: Filters; search: string; me: string; unread: number | null; accountCount: number | null;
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
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-tight">{searching ? t("search.results") : phone("title")}</h1>
          {unread !== null && <p className="text-muted-foreground mt-0.5 text-[13px]" data-testid="unread-count">{phone("unread", { count: unread })}</p>}
        </div>
        <div className="-mr-1.5 flex shrink-0 items-center">
        <Link href={settingsHref} prefetch={false} aria-label={t("settings.open")} className="group relative inline-flex size-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><span className="inline-flex size-8 items-center justify-center rounded-full border bg-background shadow-xs transition-colors group-hover:bg-muted dark:bg-input/30 [&_svg]:size-4"><Settings2 aria-hidden="true" /></span></Link>
        <button type="button" className="group relative inline-flex size-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-label={t("filters")} onClick={onFilterPane} data-testid="phone-inbox-filters">
          <span className="inline-flex size-8 items-center justify-center rounded-full border bg-background shadow-xs transition-colors group-hover:bg-muted dark:bg-input/30 [&_svg]:size-4"><SlidersHorizontal aria-hidden="true" /></span>
          {(filters.platform || filters.account || filters.kind || filters.label) && <span className="bg-primary absolute top-2 right-2 size-2 rounded-full" aria-hidden="true" />}
        </button>
        </div>
      </header>

      <div role="group" aria-label={t("tabs.label")} className="-mx-4 -my-1.5 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none]">
        {tabFolders.map((folder) => <button key={folder} type="button" aria-pressed={filters.folder === folder}
          className="group inline-flex h-11 shrink-0 items-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" onClick={() => onFilters({ ...filters, folder })} data-testid={`chip-${folder}`}>
          <span className={cn("inline-flex h-8 items-center whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors", filters.folder === folder ? "border-transparent bg-foreground text-background" : "text-muted-foreground group-hover:text-foreground")}>{t(`tabs.${folder}`)}</span></button>)}
      </div>

      <div className="flex items-center gap-2">
      <form role="search" className="min-w-0 flex-1" onSubmit={(event) => { event.preventDefault(); onSearch(draft.trim()); }}>
        <InputGroup className="h-11">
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
      <NativeSelect value={filters.kind ?? "all"} className="min-h-11 w-auto text-[13px]" aria-label={t("type.label")} onChange={(event) => { const value = event.target.value as InboxKind | "all"; onFilters({ ...filters, kind: value === "all" ? undefined : value }); }}>
        {typeFilters.map((kind) => <NativeSelectOption key={kind} value={kind}>{kind === "all" ? t("type.all") : t(`type.${kind}`)}</NativeSelectOption>)}
      </NativeSelect>
      </div>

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
              <li key={item.id}>
                <Button
                  variant="ghost"
                  onClick={() => onSelect(item.id)}
                  data-testid="row" data-unread={unreadRow} data-platform={item.account.platform} data-kind={item.kind}
                  className="h-auto min-h-11 w-full items-start justify-start gap-2.5 rounded-none px-0 py-4 text-left font-normal whitespace-normal hover:bg-transparent active:not-aria-[haspopup]:translate-y-0"
                >
                  <Avatar size="lg" className="mt-0.5 size-9 overflow-visible">
                    <AvatarFallback className="text-[11px]">{initials(title)}</AvatarFallback>
                    <AvatarBadge className="-right-1 -bottom-1 bg-background ring-background group-data-[size=lg]/avatar:size-4.5 group-data-[size=lg]/avatar:[&>svg]:size-3.5"><PlatformLogo platform={item.account.platform} colored className="size-3.5" /></AvatarBadge>
                  </Avatar>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span className={cn("truncate text-[13px]", unreadRow ? "font-semibold" : "font-medium")}><span className="sr-only">{t("row.label", { platform, kind, unread: unreadRow ? "yes" : "no" })} </span>{title}</span>
                      {time && <time dateTime={item.activityAt ?? undefined} className="text-muted-foreground ml-auto shrink-0 text-[11px] tabular-nums">{time}</time>}
                      {unreadRow && <span className="bg-primary size-2 shrink-0 rounded-full" aria-hidden="true" data-testid="unread-dot" />}
                    </div>
                    {item.preview ? <span className="text-muted-foreground line-clamp-2 text-xs leading-[1.6]">{item.preview}</span> : view.local ? <span className="text-muted-foreground text-xs">{t("search.openToRead")}</span> : null}
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-muted-foreground truncate text-[11px]">{phone("meta", { platform, kind, account: item.account.displayName ?? platform })}</span>
                      {item.assigneeId && <span className="inline-flex" data-testid="assigned-marker"><StatusBadge tone={mine ? "info" : "neutral"} dot label={mine ? t("row.assignedYou") : t("row.assigned")} /></span>}
                      {item.status === "done" && <StatusBadge tone="success" label={t("row.done")} />}
                      {item.starred && <StarIcon className="text-warning size-3.5 fill-current" aria-label={t("row.starred")} />}
                    </span>
                  </div>
                </Button>
              </li>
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
