/** Reuse only: the filter chips are ChipRow (product-list5, approved 2026-11-27), the rows PersonalNotifications through NoticeRow (dashboard-dropdown2, approved 2026-12-03) and the empty state the shared EmptyState (empty-state15). FA-4, founder approval 11–12 Dec 2026; no kit code in this file. Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Bell, CheckCheck } from "lucide-react";
import { ChipRow } from "@/components/discover/discover-chips";
import { PersonalNotifications, type PersonalNotice } from "@/components/home/personal-notifications";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { markPersonalNoticesRead, unreadSlugs, unreadTotal } from "@/lib/mark-notices-read";

/**
 * The free app's Notifications (FA-4; prototype personal-account.js `notifications`): All and Unread chips, the unread count with Mark all read, and
 * the community notices as one card of rows. Only community notices exist today, so the prototype's Learning and Events chips are left out. Mark all
 * read uses each community's own read route, as the community bell does.
 */
export function NotificationsScreen({ initial, initialUnread }: { initial: readonly PersonalNotice[]; /** Each community's unread total, listed or not. */ initialUnread: Record<string, number> }) {
  const t = useTranslations("AccountScreens.notifications");
  const [items, setItems] = useState(initial), [unreadBySlug, setUnreadBySlug] = useState(initialUnread), [filter, setFilter] = useState<"all" | "unread">("all");
  const [busy, setBusy] = useState(false), [error, setError] = useState(false);
  const unread = unreadTotal(unreadBySlug);
  const shown = filter === "unread" ? items.filter((item) => !item.read) : items;

  async function markAllRead() {
    setBusy(true); setError(false);
    const { done, failed } = await markPersonalNoticesRead(unreadSlugs(unreadBySlug));
    setUnreadBySlug((current) => Object.fromEntries(Object.entries(current).map(([slug, count]) => [slug, done.has(slug) ? 0 : count])));
    setItems((current) => current.map((item) => done.has(item.slug) ? { ...item, read: true } : item));
    setError(failed); setBusy(false);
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
    {shown.length > 0
      ? <PersonalNotifications items={shown} />
      : <EmptyState icon={Bell} illustration="emptyList" size="compact" headingLevel={2} title={filter === "unread" ? t("noUnread") : t("empty")} />}
  </div>;
}
