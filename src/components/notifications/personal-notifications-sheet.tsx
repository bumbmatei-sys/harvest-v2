/** Harvest-owned composition: the shared NotificationSheet over the person's community notices. Notes: docs/ui-sources.md. */
"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { PersonalNotice } from "@/components/home/personal-notifications";
import { NotificationSheet } from "./notification-sheet";
import { markCommunityNotices, usePersonalRows } from "./use-personal-notices";

type Summary = { unread: number; items: PersonalNotice[]; unreadBySlug: Record<string, number> };

/** The personal app's bell sheet: read when it opens; a tap marks that notice read, "Mark all" each community with something unread. */
export function PersonalNotificationsSheet({ open, onOpenChange, onUnread }: { open: boolean; onOpenChange: (open: boolean) => void; /** Keeps the bell's dot in step. */ onUnread: (unread: number) => void }) {
  const t = useTranslations("Notifications"), rowsOf = usePersonalRows();
  const [data, setData] = useState<Summary | null>(null), [error, setError] = useState("");
  const load = useCallback(async () => {
    const response = await fetch("/api/account/notifications", { cache: "no-store" }).catch(() => null);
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
  async function readAll() {
    if (!data) return;
    const done = await Promise.all(Object.entries(data.unreadBySlug).filter(([, count]) => count > 0).map(([slug]) => markCommunityNotices(slug, null)));
    await load();
    if (done.includes(false)) setError(t("failed"));
  }
  return <NotificationSheet open={open} onOpenChange={onOpenChange} rows={data && rowsOf(data.items, read)} unread={data?.unread ?? 0} onMarkAll={() => void readAll()}
    error={error} onRetry={error && !data ? () => void load() : undefined} empty={t("empty")} />;
}
