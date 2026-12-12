/** Harvest-owned composition, no kit code of its own: the card and rows are dashboard-dropdown2 (approved 2026-12-03) through NoticeRow in home-notifications.tsx. Notes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { AtSign, Bell, Heart, Megaphone, MessageCircle, MessagesSquare, ShieldCheck, type LucideIcon } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { NoticeRow } from "@/components/home/home-notifications";
import { notificationHref, summaryKey, type NotificationView } from "@/lib/notifications";
import { sectionAccent, sectionAccentClasses } from "@/lib/navigation";
import { nameInitials, seriesIndex } from "@/lib/personal-home";
import { cn } from "@/lib/utils";

export type PersonalNotice = NotificationView & { slug: string; community: string };

const icon = (kind: NotificationView["kind"]): LucideIcon => kind === "like" ? Heart : kind === "announcement" || kind === "live" ? Megaphone
  : kind === "chat_mention" ? AtSign : kind === "dm" ? MessagesSquare : kind === "reply" || kind === "thread_reply" || kind === "chat_reply" ? MessageCircle
  : kind === "warning" || kind === "held_decision" || kind === "appeal_decision" || kind === "host_queue" ? ShieldCheck : Bell;

/**
 * Who a notice is from (FA-8): the person's initials on a tile tinted in the series colours, by name, as the bell's own line already names them. A
 * notice with no named person (an announcement, a removed or hidden person) falls back to the kind icon. Profile pictures need the notification read
 * to return the actor's picture (server work), so none is drawn yet.
 */
function NoticeAvatar({ name }: { name: string }) {
  const tone = sectionAccentClasses[sectionAccent(seriesIndex(name))];
  return <Avatar aria-hidden="true" data-notice-avatar="" className="size-8 shrink-0">
    <AvatarFallback className={cn("text-xs font-semibold", tone.soft, tone.icon)}>{nameInitials(name)}</AvatarFallback>
  </Avatar>;
}

/**
 * The personal Home's notifications: the latest notices from the person's communities, newest first, in the ministry Home's notification card. Each
 * row says what happened (the community bell's own wording) over the community's name and the time, and opens the same page as the bell.
 */
export function PersonalNotifications({ items }: { items: readonly PersonalNotice[] }) {
  const t = useTranslations("CommunityNotifications");
  const line = (item: PersonalNotice) => {
    const name = item.actorName?.trim() || t("someone");
    return t(`summary.${summaryKey(item)}` as "summary.reply", { name, others: Math.max(0, item.count - 1), count: item.count });
  };
  return <Card data-personal-notifications="" className="gap-0 overflow-hidden rounded-2xl py-0">
    <ul className="divide-y">
      {items.map((item) => <NoticeRow key={`${item.slug}-${item.id}`} href={notificationHref(item.slug, item)} icon={icon(item.kind)} title={line(item)}
        type={item.community} createdAt={item.createdAt} unread={!item.read} media={item.actorName?.trim() ? <NoticeAvatar name={item.actorName.trim()} /> : undefined} />)}
    </ul>
  </Card>;
}
