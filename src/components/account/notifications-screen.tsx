/** Reuse only: the filter chips are ChipRow (product-list5, approved 2026-11-27), the rows PersonalNotifications through NoticeRow (dashboard-dropdown2, approved 2026-12-03) and the empty state the shared EmptyState (empty-state15). FA-4, founder approval 11–12 Dec 2026; no kit code in this file. Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Bell, BookOpen, CheckCheck } from "lucide-react";
import { ChipRow } from "@/components/discover/discover-chips";
import { PersonalNotifications, type PersonalNotice } from "@/components/home/personal-notifications";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

/**
 * The free app's Notifications (FA-4; prototype personal-account.js `notifications`): All and Unread chips, the unread count with Mark all read, and
 * the community notices as one card of rows. Only community notices exist today, so the prototype's Learning and Events chips are left out. Mark all
 * read uses each community's own read route, as the community bell does.
 */
export function NotificationsScreen({ initial, reminders = [] }: { initial: readonly PersonalNotice[]; /** Reading plans whose reminder is due today; they clear when the day is read. */ reminders?: readonly { planId: string; title: string }[] }) {
  const t = useTranslations("AccountScreens.notifications");
  const [items, setItems] = useState(initial), [filter, setFilter] = useState<"all" | "unread">("all");
  const [busy, setBusy] = useState(false), [error, setError] = useState(false);
  const unread = items.filter((item) => !item.read).length;
  const shown = filter === "unread" ? items.filter((item) => !item.read) : items;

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
    setItems((current) => current.map((item) => done.has(item.slug) ? { ...item, read: true } : item));
    setError(done.size < slugs.length); setBusy(false);
  }

  return <div className="space-y-3" data-notifications-screen="">
    <ChipRow label={t("filters")} labelHidden chips={[
      { id: "all", label: t("all"), active: filter === "all", onSelect: () => setFilter("all") },
      { id: "unread", label: t("unread"), active: filter === "unread", onSelect: () => setFilter("unread") },
    ]} />
    <div className="flex min-h-11 items-center justify-between gap-3">
      <p className="text-xs text-muted-foreground" role="status" data-notifications-unread="">{t("unreadCount", { count: unread })}</p>
      <Button type="button" variant="ghost" className="min-h-11 px-2 text-xs font-normal text-muted-foreground" disabled={unread === 0 || busy} onClick={() => void markAllRead()}>
        <CheckCheck aria-hidden="true" />{t("markAllRead")}
      </Button>
    </div>
    {error && <p role="alert" className="text-xs text-destructive">{t("markFailed")}</p>}
    {reminders.length > 0 && <ul className="divide-y rounded-2xl border bg-card shadow-soft" data-plan-reminders="">{reminders.map((plan) => <li key={plan.planId}>
      <Link href={`/bible/plans/${plan.planId}/overview`} prefetch={false} className="flex min-h-14 items-center gap-3 px-4 py-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <BookOpen aria-hidden="true" className="size-5 shrink-0" /><span className="min-w-0"><span className="block truncate text-sm font-medium">{plan.title}</span><span className="block text-xs text-muted-foreground">{t("planReminder")}</span></span>
      </Link>
    </li>)}</ul>}
    {shown.length > 0
      ? <PersonalNotifications items={shown} />
      : reminders.length > 0 ? null : <EmptyState icon={Bell} illustration="emptyList" size="compact" headingLevel={2} title={filter === "unread" ? t("noUnread") : t("empty")} />}
  </div>;
}
