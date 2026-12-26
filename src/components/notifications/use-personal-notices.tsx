"use client";
import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { AtSign, CalendarDays, CalendarX2, Heart, Megaphone, MessageCircle, MessagesSquare, Radio, ShieldCheck } from "lucide-react";
import type { PersonalNotice } from "@/components/home/personal-notifications";
import type { DockApp } from "@/components/phone-nav/app-dock";
import { notificationHref, summaryKey } from "@/lib/notifications";
import type { FeedItem } from "@/lib/notification-feed";
import type { NotificationRow } from "./notification-sheet";

function look(kind: PersonalNotice["kind"]): { icon: DockApp["icon"]; tone: DockApp["tone"] } {
  if (kind === "like") return { icon: Heart, tone: "rose" };
  if (kind === "announcement" || kind === "live") return { icon: Megaphone, tone: "orange" };
  if (kind === "chat_mention") return { icon: AtSign, tone: "violet" };
  if (kind === "dm") return { icon: MessagesSquare, tone: "green" };
  if (kind === "reply" || kind === "thread_reply" || kind === "chat_reply") return { icon: MessageCircle, tone: "violet" };
  return { icon: ShieldCheck, tone: "orange" };
}

/** Community notices as notification rows (the community bell's own wording and destinations), and marking one read on its community. */
export function usePersonalRows() {
  const t = useTranslations("CommunityNotifications");
  return useCallback((items: readonly PersonalNotice[], onOpen: (item: PersonalNotice) => void): NotificationRow[] => items.map((item) => {
    const name = item.actorName?.trim() || t("someone");
    return { id: `${item.slug}-${item.id}`, title: t(`summary.${summaryKey(item)}` as "summary.reply", { name, others: Math.max(0, item.count - 1), count: item.count }), detail: item.community,
      createdAt: item.createdAt, unread: !item.read, href: notificationHref(item.slug, item), ...look(item.kind), onOpen: () => onOpen(item) };
  }), [t]);
}
/** "This event changed" and "starting soon" rows (they are not a community's bell's). */
export function useEventRows() {
  const t = useTranslations("Notifications");
  return useCallback((items: readonly FeedItem[], onOpen: (item: FeedItem) => void): NotificationRow[] => items.map((item) => ({ id: `event-${item.id}`, title: item.subject ?? "", detail: [t(`kinds.${item.kind}` as "kinds.event_changed"), item.source === "roster" ? item.actorName : null].filter(Boolean).join(" · "),
    createdAt: item.createdAt, unread: item.unread, href: item.href, icon: item.kind === "live_reminder" ? Radio : item.kind === "volunteer_cancelled" ? CalendarX2 : CalendarDays, tone: item.kind === "live_reminder" || item.kind === "volunteer_cancelled" ? "rose" : "orange", onOpen: () => onOpen(item) })), [t]);
}
export const markEventNotices = (ids: string[] | "all") => fetch("/api/account/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }), keepalive: true }).then((response) => response.ok, () => false);
export const markCommunityNotices = (slug: string, ids: string[] | null) => fetch(`/api/communities/${encodeURIComponent(slug)}/notifications/read`,
  { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ ids }), keepalive: true }).then((response) => response.ok, () => false);
