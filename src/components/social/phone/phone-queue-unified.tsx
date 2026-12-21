/** Harvest-owned layout for unified phone Social posts/queue list (`title · search · chips · list · •••`); reuses existing shadcn and shared phone-nav parts only. Notes in docs/ui-sources.md. */
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  ChartLine,
  ChevronRight,
  Clock3,
  FilePenLine,
  Link2,
  Plus,
  Search,
  Send,
  Settings2,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { ChipRow } from "@/components/discover/discover-chips";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneMoreSheet, type PhoneAction } from "@/components/phone-nav/phone-more-sheet";
import { deliveryTone } from "@/components/social/delivery-results";
import { PlatformLogo } from "@/components/social/platform-logo";
import { cardWhen } from "@/components/social/phone/phone-post-card";
import type { ConnectionView, DraftSummary, PlannerItem, Schedule } from "@/lib/social/api";
import { platformLabels } from "@/lib/social/labels";
import type { PhoneTone } from "@/lib/phone-apps";
import type { SocialPlatform } from "@/lib/social/platforms";

type Show = "all" | "upcoming" | "drafts" | "sent" | "attention";

type UnifiedRow =
  | {
      kind: "post";
      bucket: "upcoming" | "attention" | "sent";
      key: string;
      entry: PlannerItem[];
      first: PlannerItem;
      title: string;
      whenIso: string;
      timeZone: string;
      platforms: SocialPlatform[];
      searchText: string;
    }
  | {
      kind: "draft";
      bucket: "drafts";
      key: string;
      draft: DraftSummary;
      title: string;
      whenIso: string;
      timeZone: string;
      platforms: SocialPlatform[];
      searchText: string;
    };

const bucketTile: Record<UnifiedRow["bucket"], { icon: typeof CalendarClock; tone: PhoneTone }> = {
  attention: { icon: AlertTriangle, tone: "rose" },
  upcoming: { icon: CalendarClock, tone: "blue" },
  drafts: { icon: FilePenLine, tone: "slate" },
  sent: { icon: Send, tone: "green" },
};

/**
 * Unified phone Social posts list (`title · search · chips · list · •••`): flat divided rows using shared shadcn & phone-nav components,
 * preserving existing Social data, schedule switching, create action, post detail dialog, and draft composer links.
 */
export function PhoneQueueUnified({
  tenantId,
  zone,
  schedules,
  schedule,
  onSchedule,
  onManage,
  connections,
  drafts,
  newPostHref,
  items,
  failed,
  upcoming,
  attention,
  sent,
  onOpenPost,
}: {
  tenantId: string;
  zone: string;
  schedules: readonly Schedule[];
  schedule: string;
  onSchedule: (id: string) => void;
  onManage: () => void;
  connections: readonly ConnectionView[];
  drafts: readonly DraftSummary[];
  newPostHref: string;
  items: PlannerItem[] | null;
  failed: boolean;
  upcoming: readonly PlannerItem[][];
  attention: readonly PlannerItem[][];
  sent: readonly PlannerItem[][];
  onOpenPost: (item: PlannerItem) => void;
}) {
  const t = useTranslations("SocialPhone.queue");
  const u = useTranslations("SocialPhone.queue.unified");
  const p = useTranslations("SocialPublish.planner");
  const d = useTranslations("SocialPublish.drafts");
  const s = useTranslations("SocialPublish.status");
  const nav = useTranslations("SocialPublish.nav");
  const locale = useLocale();
  const router = useRouter();

  const [query, setQuery] = useState("");
  const [show, setShow] = useState<Show>("all");

  const days = useMemo(
    () => ({ today: t("today"), yesterday: t("yesterday"), tomorrow: t("tomorrow") }),
    [t],
  );

  const connectionMap = useMemo(
    () => new Map(connections.map((entry) => [entry.id, entry])),
    [connections],
  );

  const allRows = useMemo<UnifiedRow[]>(() => {
    const postRow = (entry: PlannerItem[], bucket: "upcoming" | "attention" | "sent"): UnifiedRow => {
      const first = entry[0];
      const platforms = entry.flatMap((item) => (item.platform ? [item.platform] : []));
      const names = entry.map((item) => {
        const connection = item.connectionId ? connectionMap.get(item.connectionId) : undefined;
        return [connection?.displayName, item.platform ? platformLabels[item.platform] : ""].filter(Boolean).join(" ");
      });
      const title = first.summary || p("noText");
      return {
        kind: "post",
        bucket,
        key: `${bucket}:${first.id}`,
        entry,
        first,
        title,
        whenIso: first.at,
        timeZone: first.displayTimezone || zone,
        platforms,
        searchText: [title, ...names].join(" ").toLowerCase(),
      };
    };

    const draftRows: UnifiedRow[] = drafts.map((draft) => {
      const linked = draft.connectionIds.flatMap((id) => {
        const connection = connectionMap.get(id);
        return connection ? [connection] : [];
      });
      const title = draft.summary || d("untitled");
      return {
        kind: "draft",
        bucket: "drafts",
        key: `draft:${draft.id}`,
        draft,
        title,
        whenIso: draft.updatedAt,
        timeZone: zone,
        platforms: linked.map((connection) => connection.platform),
        searchText: [title, ...linked.map((c) => `${c.displayName ?? ""} ${platformLabels[c.platform]}`)].join(" ").toLowerCase(),
      };
    });

    return [
      ...attention.map((entry) => postRow(entry, "attention")),
      ...upcoming.map((entry) => postRow(entry, "upcoming")),
      ...draftRows,
      ...sent.map((entry) => postRow(entry, "sent")),
    ];
  }, [attention, upcoming, drafts, sent, connectionMap, zone, p, d]);

  const effectiveShow: Show = show === "attention" && attention.length === 0 ? "all" : show;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return allRows.filter((row) => {
      if (effectiveShow !== "all" && row.bucket !== effectiveShow) return false;
      if (needle && !row.searchText.includes(needle)) return false;
      return true;
    });
  }, [allRows, effectiveShow, query]);

  const chips = useMemo(() => {
    const list: { id: Show; label: string; active: boolean; onSelect: () => void }[] = [
      { id: "all", label: u("chips.all"), active: effectiveShow === "all", onSelect: () => setShow("all") },
      { id: "upcoming", label: u("chips.upcoming"), active: effectiveShow === "upcoming", onSelect: () => setShow("upcoming") },
      { id: "drafts", label: u("chips.drafts"), active: effectiveShow === "drafts", onSelect: () => setShow("drafts") },
      { id: "sent", label: u("chips.sent"), active: effectiveShow === "sent", onSelect: () => setShow("sent") },
    ];
    if (attention.length > 0) {
      list.splice(1, 0, {
        id: "attention",
        label: u("chips.attention"),
        active: effectiveShow === "attention",
        onSelect: () => setShow("attention"),
      });
    }
    return list;
  }, [effectiveShow, attention.length, u]);

  const moreActions = useMemo<PhoneAction[]>(() => {
    const actions: PhoneAction[] = [
      { id: "posting-times", label: t("postingTimes"), icon: Settings2, onSelect: onManage },
      { id: "calendar", label: nav("calendar"), icon: Calendar, href: `/workspaces/${tenantId}/social/planner?view=calendar` },
      { id: "accounts", label: nav("accounts"), icon: Link2, href: `/workspaces/${tenantId}/social/accounts` },
      { id: "analytics", label: u("analytics"), icon: ChartLine, href: `/workspaces/${tenantId}/social/analytics` },
    ];
    if (schedules.length > 0) {
      actions.push(
        { id: "schedule-all", label: u("allSchedules"), icon: Clock3, checked: !schedule, onSelect: () => onSchedule("") },
        ...schedules.map((entry) => ({
          id: `schedule-${entry.id}`,
          label: entry.name,
          icon: Clock3,
          checked: schedule === entry.id,
          onSelect: () => onSchedule(entry.id),
        })),
      );
    }
    return actions;
  }, [t, u, nav, onManage, onSchedule, schedules, schedule, tenantId]);

  const hasAny = allRows.length > 0;
  const searchActive = query.trim().length > 0;

  return (
    <PhoneListHead className="min-w-0 space-y-4" data-testid="phone-queue">
      <div {...phoneListFlat} data-density="compact">
        <h1 className="sr-only">{t("title")}</h1>
        <div {...phoneListSlot("lead")} className="relative min-w-0">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={u("search")}
            aria-label={u("search")}
            className="min-h-11 rounded-[13px] ps-9"
          />
        </div>
        <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1">
          <PhoneMoreSheet title={nav("label")} label={u("more")} actions={moreActions} />
          <PhoneRoundButton
            label={p("newPost")}
            data-list-add=""
            onClick={() => router.push(newPostHref)}
          >
            <Plus aria-hidden="true" className="size-5" />
          </PhoneRoundButton>
        </div>
        <div {...phoneListSlot("chips")}>
          <ChipRow label={u("show")} labelHidden className="mx-0 px-0" chips={chips} />
        </div>
        <div {...phoneListSlot("count")}>
          <p data-phone-count className="text-muted-foreground">
            {u("count", { count: filtered.length })}
          </p>
        </div>
      </div>

      {failed ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{p("loadFailed")}</AlertDescription>
        </Alert>
      ) : items === null ? (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={searchActive ? Search : CalendarClock}
          size="compact"
          title={searchActive ? u("noMatch") : t("emptyTitle")}
          description={searchActive || hasAny ? undefined : t("emptyBody")}
          action={
            !searchActive ? (
              <Button asChild className="min-h-11">
                <Link href={newPostHref} prefetch={false}>
                  <Plus aria-hidden="true" />
                  {p("newPost")}
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul
          aria-label={p("queueLabel")}
          data-phone-rows=""
          data-testid="queue-list"
          className="flex flex-col divide-y divide-[var(--hv-row-line)] border-t border-[var(--hv-row-line)]"
        >
          {filtered.map((row) => {
            const tile = bucketTile[row.bucket];
            const when = cardWhen(row.whenIso, row.timeZone, locale, days);
            const badge =
              row.kind === "draft" ? (
                <StatusBadge tone="neutral" label={t("draft")} dot />
              ) : (
                <StatusBadge
                  tone={row.bucket === "attention" ? "danger" : row.bucket === "sent" ? "success" : deliveryTone(row.first.status)}
                  label={row.bucket === "sent" ? p("sent") : s(row.first.status)}
                  dot
                />
              );
            const body = (
              <>
                <ItemMedia>
                  <AppTile app={tile} className="size-10 rounded-[10px]" />
                </ItemMedia>
                <ItemContent className="min-w-0 gap-0.5">
                  <ItemTitle className="w-full min-w-0 truncate text-[15px] font-medium">
                    {row.title}
                  </ItemTitle>
                  <ItemDescription className="flex min-w-0 items-center gap-2 text-xs line-clamp-none">
                    <span className="shrink-0">{badge}</span>
                    <span className="min-w-0 truncate tabular-nums">{when}</span>
                    {row.platforms.length > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
                        {row.platforms.slice(0, 3).map((platform, index) => (
                          <span key={`${platform}-${index}`} className="inline-flex">
                            <PlatformLogo platform={platform} className="size-3.5" />
                            <span className="sr-only">{platformLabels[platform]}</span>
                          </span>
                        ))}
                      </span>
                    )}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                </ItemActions>
              </>
            );

            return (
              <li
                key={row.key}
                data-testid={row.kind === "draft" ? "draft-item" : row.bucket === "sent" ? "sent-item" : "queue-item"}
                data-queue-kind={row.bucket === "upcoming" ? "scheduled" : row.bucket === "drafts" ? "draft" : row.bucket}
              >
                <Item asChild size="sm" className="min-h-14 w-full flex-nowrap rounded-none border-0 px-0 py-2.5 hover:bg-accent/40">
                  {row.kind === "draft" ? (
                    <Link
                      href={`/workspaces/${tenantId}/social/compose?draft=${row.draft.id}`}
                      prefetch={false}
                      aria-label={u("openLabel", { action: d("open"), title: row.title })}
                      className="w-full text-left"
                    >
                      {body}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenPost(row.first)}
                      aria-label={u("openLabel", { action: p("postTitle"), title: row.title })}
                      className="w-full text-left"
                    >
                      {body}
                    </button>
                  )}
                </Item>
              </li>
            );
          })}
        </ul>
      )}
    </PhoneListHead>
  );
}
