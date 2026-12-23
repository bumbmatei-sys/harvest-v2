/** Reuse only: the filter chips are ChipRow (product-list5, approved 2026-11-27), the day-grouped rows the shared NotificationDays and the empty state the shared EmptyState (empty-state15). FA-4, founder approval 11–12 Dec 2026; no kit code in this file. Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Bell, CheckCheck } from "lucide-react";
import { ChipRow } from "@/components/discover/discover-chips";
import type { PersonalNotice } from "@/components/home/personal-notifications";
import { NotificationDays } from "@/components/notifications/notification-sheet";
import { markCommunityNotices, usePersonalRows } from "@/components/notifications/use-personal-notices";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

/**
 * The free app's Notifications (FA-4; prototype personal-account.js `notifications`): All and Unread chips, the unread count with Mark all read, and
 * the community notices as one card of rows. Only community notices exist today, so the prototype's Learning and Events chips are left out. Mark all
 * read uses each community's own read route, as the community bell does.
 */
export function NotificationsScreen({ initial }: { initial: readonly PersonalNotice[] }) {
  const t = useTranslations("AccountScreens.notifications");
  const [items, setItems] = useState(initial), [filter, setFilter] = useState<"all" | "unread">("all");
  const [busy, setBusy] = useState(false), [error, setError] = useState(false);
  const unread = items.filter((item) => !item.read).length;
  const shown = filter === "unread" ? items.filter((item) => !item.read) : items;

  const rowsOf = usePersonalRows();
  function markOne(item: PersonalNotice) {
    if (item.read) return;
    setItems((current) => current.map((other) => other.id === item.id && other.slug === item.slug ? { ...other, read: true } : other));
    void markCommunityNotices(item.slug, [item.id]);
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
    {shown.length > 0
      ? <div data-personal-notifications=""><NotificationDays rows={rowsOf(shown, markOne)} /></div>
      : <EmptyState icon={Bell} illustration="emptyList" size="compact" headingLevel={2} title={filter === "unread" ? t("noUnread") : t("empty")} />}
  </div>;
}
