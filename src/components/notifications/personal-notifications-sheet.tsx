/** Harvest-owned composition: the shared NotificationSheet over the person's community notices. Notes: docs/ui-sources.md. */
"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NoticeKindSheet } from "./notice-kind-switches";
import type { PersonalNotice } from "@/components/home/personal-notifications";
import { NotificationSheet } from "./notification-sheet";
import type { FeedItem } from "@/lib/notification-feed";
import { markCommunityNotices, markEventNotices, useEventRows, usePersonalRows } from "./use-personal-notices";

type Summary = { unread: number; items: PersonalNotice[]; unreadBySlug: Record<string, number>; events?: FeedItem[] };

/** The personal app's bell sheet: read when it opens; a tap marks that notice read, "Mark all" each community with something unread. */
export function PersonalNotificationsSheet({ open, onOpenChange, onUnread }: { open: boolean; onOpenChange: (open: boolean) => void; /** Keeps the bell's dot in step. */ onUnread: (unread: number) => void }) {
  const t = useTranslations("Notifications"), rowsOf = usePersonalRows(), eventRowsOf = useEventRows();
  const [data, setData] = useState<Summary | null>(null), [error, setError] = useState(""), [settings, setSettings] = useState(false);
  const load = useCallback(async () => {
    const response = await fetch("/api/account/notifications", { cache: "no-store" }).catch(() => null);
    // With communities off there is nothing to tell: the sheet is simply quiet.
    if (response?.status === 404) { setData({ unread: 0, items: [], unreadBySlug: {} }); setError(""); return; }
    if (!response?.ok) { setError(t("failed")); return; }
    const next = await response.json() as Summary;
    setData(next); setError(""); onUnread(next.unread);
  }, [t, onUnread]);
  useEffect(() => { if (open) void Promise.resolve().then(load); }, [open, load]);
  function read(item: PersonalNotice) {
    if (item.read || !data) return;
    const unread = Math.max(0, data.unread - 1);
    setData({ ...data, unread, items: data.items.map((other) => other.id === item.id && other.slug === item.slug ? { ...other, read: true } : other) });
    onUnread(unread);
    void markCommunityNotices(item.slug, [item.id]);
  }
  function readEvent(item: FeedItem) {
    if (!item.unread || !data) return;
    const unread = Math.max(0, data.unread - 1);
    setData({ ...data, unread, events: data.events?.map((other) => other.id === item.id ? { ...other, unread: false } : other) });
    onUnread(unread);
    void markEventNotices([item.id]);
  }
  async function readAll() {
    if (!data) return;
    const done = await Promise.all(Object.entries(data.unreadBySlug).filter(([, count]) => count > 0).map(([slug]) => markCommunityNotices(slug, null)).concat(data.events?.some((item) => item.unread) ? [markEventNotices("all")] : []));
    await load();
    if (done.includes(false)) setError(t("failed"));
  }
  return <><NotificationSheet open={open} onOpenChange={onOpenChange} rows={data && [...rowsOf(data.items, read), ...eventRowsOf(data.events ?? [], readEvent)].toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))} unread={data?.unread ?? 0} onMarkAll={() => void readAll()}
    error={error} onRetry={error && !data ? () => void load() : undefined} empty={t("empty")}
    tools={<Button type="button" variant="ghost" size="icon" className="size-11 text-muted-foreground" aria-label={t("settings")} onClick={() => setSettings(true)} data-notification-settings=""><Ellipsis aria-hidden="true" className="size-5" /></Button>} />
    <NoticeKindSheet tenantId={null} open={settings} onOpenChange={setSettings} /></>;
}
