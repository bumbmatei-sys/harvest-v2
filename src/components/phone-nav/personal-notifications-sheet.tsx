/** Harvest-owned composition, no kit code of its own: the shared NotificationSheet over the person's community notices. Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AtSign, Bell, Heart, Megaphone, MessageCircle, MessagesSquare, ShieldCheck } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import type { PersonalNotice } from "@/components/home/personal-notifications";
import { markPersonalNoticesRead } from "@/lib/mark-notices-read";
import { notificationHref, summaryKey } from "@/lib/notifications";
import { NotificationSheet, type NotificationRow } from "./notification-sheet";

const look = (kind: PersonalNotice["kind"]): Pick<NotificationRow, "icon" | "tone"> =>
  kind === "like" ? { icon: Heart, tone: "rose" } : kind === "announcement" || kind === "live" ? { icon: Megaphone, tone: "violet" }
    : kind === "chat_mention" ? { icon: AtSign, tone: "teal" } : kind === "dm" ? { icon: MessagesSquare, tone: "teal" }
      : kind === "reply" || kind === "thread_reply" || kind === "chat_reply" ? { icon: MessageCircle, tone: "blue" }
        : kind === "warning" || kind === "held_decision" || kind === "appeal_decision" || kind === "host_queue" ? { icon: ShieldCheck, tone: "slate" } : { icon: Bell, tone: "orange" };

type Notices = { unread: number; items: PersonalNotice[]; unreadBySlug: Record<string, number> };

/** The personal bell's sheet. It reads when opened, so nothing is loaded for a bell nobody presses. */
export function PersonalNotificationsSheet({ open, onOpenChange, onUnread }: { open: boolean; onOpenChange: (open: boolean) => void; /** Keeps the header's dot in step. */ onUnread: (unread: number) => void }) {
  const t = useTranslations("AccountScreens.notifications"), summary = useTranslations("CommunityNotifications");
  const [data, setData] = useState<Notices | null>(null);
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState<"load" | "mark" | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetch("/api/account/notifications", { cache: "no-store", signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error(); return response.json() as Promise<Notices>; })
      .then((body) => { setData(body); setFailure(null); onUnread(body.unread); })
      .catch(() => { if (!controller.signal.aborted) setFailure("load"); });
    return () => controller.abort();
  }, [open, onUnread, attempt]);

  async function markAll() {
    if (!data) return;
    setBusy(true); setFailure(null);
    const slugs = Object.keys(data.unreadBySlug).filter((slug) => data.unreadBySlug[slug]! > 0);
    const { done, failed } = await markPersonalNoticesRead(slugs);
    const items = data.items.map((item) => done.has(item.slug) ? { ...item, read: true } : item);
    const unreadBySlug = Object.fromEntries(Object.entries(data.unreadBySlug).map(([slug, count]) => [slug, done.has(slug) ? 0 : count]));
    const unread = Object.values(unreadBySlug).reduce((sum, count) => sum + count, 0);
    setData({ unread, items, unreadBySlug }); onUnread(unread); setFailure(failed ? "mark" : null); setBusy(false);
  }

  const rows = data?.items.map((item): NotificationRow => ({
    id: `${item.slug}-${item.id}`, ...look(item.kind), href: notificationHref(item.slug, item), createdAt: item.createdAt, unread: !item.read, detail: item.community,
    title: summary(`summary.${summaryKey(item)}` as "summary.reply", { name: item.actorName?.trim() || summary("someone"), others: Math.max(0, item.count - 1), count: item.count }),
  })) ?? null;
  return <NotificationSheet open={open} onOpenChange={onOpenChange} rows={rows} unread={data?.unread ?? 0} onMarkAll={() => void markAll()} busy={busy}
    error={failure ? t(failure === "load" ? "loadFailed" : "markFailed") : undefined}
    onRetry={failure === "load" && !data ? () => { setFailure(null); setAttempt((value) => value + 1); } : undefined}
    empty={<EmptyState icon={Bell} size="compact" headingLevel={3} title={t("empty")} />} />;
}
