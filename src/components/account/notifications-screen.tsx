/** Reuse only: the filter chips are ChipRow (product-list5, approved 2026-11-27), the day-grouped rows the shared NotificationDays and the empty state the shared EmptyState (empty-state15). FA-4, founder approval 11–12 Dec 2026; no kit code in this file. Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Bell, BookOpen, CheckCheck } from "lucide-react";
import { ChipRow } from "@/components/discover/discover-chips";
import type { PersonalNotice } from "@/components/home/personal-notifications";
import { NotificationDays } from "@/components/notifications/notification-sheet";
import type { FeedItem } from "@/lib/notification-feed";
import { markCommunityNotices, markEventNotices, useEventRows, usePersonalRows } from "@/components/notifications/use-personal-notices";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { useServerRows } from "@/hooks/use-server-rows";

const noEvents: readonly FeedItem[] = [];

/**
 * The free app's Notifications (FA-4; prototype personal-account.js `notifications`): All and Unread chips, the unread count with Mark all read, and
 * the community notices as one card of rows. Only community notices exist today, so the prototype's Learning and Events chips are left out. Mark all
 * read uses each community's own read route, as the community bell does.
 */
export function NotificationsScreen({ initial, initialEvents = noEvents, reminders = [], waiting = false }: {
  /** Something above this list still waits for an answer: it never says all is read while it does. */ waiting?: boolean; initial: readonly PersonalNotice[]; /** Changes to events the person is registered for. */ initialEvents?: readonly FeedItem[]; /** Reading plans whose reminder is due today; they clear when the day is read. */ reminders?: readonly { planId: string; title: string }[] }) {
  const t = useTranslations("AccountScreens.notifications"), shared = useTranslations("Notifications");
  const [items, setItems] = useServerRows(initial), [filter, setFilter] = useState<"all" | "unread">("all");
  const [busy, setBusy] = useState(false), [error, setError] = useState(false);
  const [events, setEvents] = useServerRows(initialEvents), eventRowsOf = useEventRows();
  const unread = items.filter((item) => !item.read).length + events.filter((item) => item.unread).length;
  const shown = filter === "unread" ? items.filter((item) => !item.read) : items;
  const shownEvents = filter === "unread" ? events.filter((item) => item.unread) : events;

  const rowsOf = usePersonalRows();
  function markOne(item: PersonalNotice) {
    if (item.read) return;
    setItems((current) => current.map((other) => other.id === item.id && other.slug === item.slug ? { ...other, read: true } : other));
    void markCommunityNotices(item.slug, [item.id]);
  }

  function markEvent(item: FeedItem) {
    if (!item.unread) return;
    setEvents((current) => current.map((other) => other.id === item.id ? { ...other, unread: false } : other));
    void markEventNotices([item.id]);
  }

  async function markAllRead() {
    setBusy(true); setError(false);
    const slugs = [...new Set(items.filter((item) => !item.read).map((item) => item.slug))];
    const results = await Promise.all(slugs.map(async (slug) => {
      try {
        const response = await fetch(`/api/communities/${encodeURIComponent(slug)}/notifications/read`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ ids: null }) });
        return response.ok ? slug : null;
      } catch { return null; }
    }));
    const done = new Set(results.filter((slug): slug is string => slug !== null));
    if (events.some((item) => item.unread) && await markEventNotices("all")) setEvents((current) => current.map((item) => ({ ...item, unread: false })));
    setItems((current) => current.map((item) => done.has(item.slug) ? { ...item, read: true } : item));
    setError(done.size < slugs.length); setBusy(false);
  }

  // Nothing but the questions above: no filters, count or "all read" under them.
  if (waiting && items.length + events.length + reminders.length === 0) return null;
  return <div className="space-y-3" data-notifications-screen="">
    <ChipRow label={t("filters")} labelHidden chips={[
      { id: "all", label: t("all"), active: filter === "all", onSelect: () => setFilter("all") },
      { id: "unread", label: t("unread"), active: filter === "unread", onSelect: () => setFilter("unread") },
    ]} />
    <div className="flex min-h-11 items-center justify-between gap-3">
      <p className="text-xs text-muted-foreground" role="status" data-notifications-unread="">{t("unreadCount", { count: unread })}</p>
      <Button type="button" variant="ghost" className="min-h-11 px-2 text-xs font-normal text-muted-foreground" disabled={unread === 0 || busy} onClick={() => void markAllRead()}>
        <CheckCheck aria-hidden="true" />{shared("markAll")}
      </Button>
    </div>
    {error && <p role="alert" className="text-xs text-destructive">{t("markFailed")}</p>}
    {reminders.length > 0 && <ul className="divide-y rounded-2xl border bg-card shadow-soft" data-plan-reminders="">{reminders.map((plan) => <li key={plan.planId}>
      <Link href={`/bible/plans/${plan.planId}/overview`} prefetch={false} className="flex min-h-14 items-center gap-3 px-4 py-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <BookOpen aria-hidden="true" className="size-5 shrink-0" /><span className="min-w-0"><span className="block truncate text-sm font-medium">{plan.title}</span><span className="block text-xs text-muted-foreground">{t("planReminder")}</span></span>
      </Link>
    </li>)}</ul>}
    {shown.length + shownEvents.length > 0
      ? <div data-personal-notifications=""><NotificationDays rows={[...rowsOf(shown, markOne), ...eventRowsOf(shownEvents, markEvent)].toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))} /></div>
      : reminders.length > 0 || waiting ? null : <EmptyState icon={Bell} illustration="emptyNotifications" headingLevel={2} title={filter === "unread" ? t("noUnread") : shared("empty")} />}
  </div>;
}
