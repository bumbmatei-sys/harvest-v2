/** Derived from Shadcn UI Kit item dashboard-shell4 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens). Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { createContext, useContext, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { CalendarDays, GraduationCap, Info, LayoutList, MessageCircle, MessagesSquare, Package, RadioTower, ShieldCheck, Trophy, Users } from "lucide-react";

import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { IconRailSidebar, type RailItem } from "@/components/shell/icon-rail";
import { NotificationBell } from "@/components/communities/notification-bell";
import { CommunityMenu } from "@/components/communities/community-menu";
import { HereNow, useCommunityPresence } from "@/components/communities/community-presence";
import { CommunityEmbedScope } from "@/components/communities/community-embed";
import { PillRow } from "@/components/phone-nav/page-pills";
import type { NotificationPrefs } from "@/lib/notifications";
import { usePolling } from "@/hooks/use-polling";
import { chatUnreadTotal, type ChatChannel } from "@/lib/chat-view";
import { cn } from "@/lib/utils";

const ChatUnreadContext = createContext<(count: number) => void>(() => {});
export function useChatUnreadBadge() { return useContext(ChatUnreadContext); }

type Item = RailItem & { match?: string[] };
/** Inside the ministry app (founder, 6 Dec 2026): the community's address under the ministry, where its member screens open in the ministry shell. */
export type CommunityEmbed = { base: string };

/**
 * Member layout for a community (C09): the kit's icon rail (round buttons, the primary one active) in an inset sidebar and its
 * site header with the community name, the current section and the notification bell. Below 1024px the rail is the Harvest bottom bar.
 * A page that marks an element `data-phone-fullscreen` (a detail screen with its own back bar) also gets no header and no bottom bar on phones.
 * `chatView` makes the chat full screen on phones, like a messaging app: no header and no bottom bar (the chat supplies its own back control).
 */
export function CommunityShell({ slug, name, chat = false, events = false, shelf = false, points = false, live = false, chatView = false, initialChatUnread = 0, moderation = null, notifications, embed, link, children }: { slug: string; name: string; /** M20: the community page address the More menu copies. */ link?: string; chat?: boolean; events?: boolean; /** Community Live: a stream is scheduled, live or recent (behind the Live gate). */ live?: boolean; /** C13/C16: the Classroom and Products tabs (free catalogue gate). */ shelf?: boolean; /** C19: the Points tab (members while points are on; hosts always, so they can turn them on). */ points?: boolean; chatView?: boolean; initialChatUnread?: number; moderation?: number | null; notifications?: { unread: number; prefs: NotificationPrefs };
  /** Desktop inside the ministry app: no rail, header or phone bar of its own; the community's name, its sections as pills and the screen, in the ministry shell. */
  embed?: CommunityEmbed; children: React.ReactNode }) {
  const t = useTranslations("CommunityShell"), pathname = usePathname(), own = `/communities/${slug}`, base = embed?.base ?? own;
  const [badge, setBadge] = useState(initialChatUnread);
  // M20: who is here now, under the community name on phones (exact from 5, "a few" below); the ministry app's desktop view does not ask.
  const presence = useCommunityPresence(slug, !embed);
  const etag = useRef<{ slug: string; tag: string | null }>(null);
  usePolling({
    resource: chat && !chatView && !embed ? `/api${own}/chat/state` : null,
    mode: "rail",
    poll: async signal => {
      const current = etag.current?.slug === slug ? etag.current.tag : null;
      const response = await fetch(`/api${own}/chat/state`, { signal, cache: "no-store", headers: current ? { "If-None-Match": current } : undefined });
      if (response.ok) {
        const data: { channels: ChatChannel[] } = await response.json();
        if (!signal.aborted) { etag.current = { slug, tag: response.headers.get("ETag") }; setBadge(chatUnreadTotal(data.channels)); }
      }
      return response;
    },
    onStop: () => setBadge(0),
  });
  const items: Item[] = [
    ...(chat ? [{ id: "chat", icon: MessagesSquare, href: `${own}/chat`, match: [`${own}/chat`], badge }] : []),
    ...(live ? [{ id: "live", icon: RadioTower, href: `${own}/live`, match: [`${own}/live`] }] : []), { id: "forum", icon: LayoutList, href: `${base}/forum`, match: [`${base}/forum`, `${base}/posts`] },
    ...(shelf ? [{ id: "classroom", icon: GraduationCap, href: `${base}/classroom`, match: [`${base}/classroom`] }] : []),
    ...(events ? [{ id: "events", icon: CalendarDays, href: `${base}/events`, match: [`${base}/events`] }] : [{ id: "events", icon: CalendarDays, soon: true as const }]),
    shelf ? { id: "products", icon: Package, href: `${base}/products`, match: [`${base}/products`] } : { id: "products", icon: Package, soon: true as const },
    { id: "members", icon: Users, href: `${base}/members`, match: [`${base}/members`] },
    ...(points ? [{ id: "points", icon: Trophy, href: `${base}/points`, match: [`${base}/points`] }] : []),
    chat ? { id: "messages", icon: MessageCircle, href: `${own}/messages`, match: [`${own}/messages`] } : { id: "messages", icon: MessageCircle, soon: true as const },
    { id: "about", icon: Info, href: `${base}/about`, match: [`${base}/about`] },
    // C12a: hosts only, with open reports plus held items as a badge.
    ...(moderation === null ? [] : [{ id: "moderation", icon: ShieldCheck, href: `${base}/moderation`, match: [`${base}/moderation`], badge: moderation }]),
  ];
  const isActive = (item: Item) => Boolean(item.match?.some((m) => pathname.startsWith(m)));
  const label = (item: Item) => t(`items.${item.id}` as "items.forum");
  const section = items.find(isActive);

  if (embed) {
    // Chat and messages open in the community's own full-screen shell; the other sections are pills under the community's name.
    const pills = items.filter((item) => item.href && !item.soon).map((item) => ({ id: item.id, href: item.href!, icon: item.icon, active: isActive(item),
      label: item.badge && item.id !== "chat" ? `${label(item)} ${item.badge > 99 ? t("manyItems") : item.badge}` : label(item) }));
    return <CommunityEmbedScope slug={slug} base={embed.base}>
      <div className="space-y-4" data-community-embed-header="">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid min-w-0 gap-0.5">
            <h1 className="text-page-title truncate font-semibold tracking-tight">{name}</h1>
            {section && <p className="text-muted-foreground truncate text-sm">{label(section)}</p>}
          </div>
          {notifications && <NotificationBell slug={slug} unread={notifications.unread} prefs={notifications.prefs} />}
        </div>
        <PillRow id={`community-${slug}`} label={t("navigation")} items={pills} className="w-fit max-w-full" />
      </div>
      <div id="community-main" tabIndex={-1} className="mt-6 min-w-0 outline-none has-[[data-surface=sunken]]:bg-muted">
        <ChatUnreadContext.Provider value={setBadge}>{children}</ChatUnreadContext.Provider>
      </div>
    </CommunityEmbedScope>;
  }

  return (
    <SidebarProvider
      open
      persist={false}
      className="min-h-dvh pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] max-lg:[&:has([data-phone-fullscreen])_[data-community-header]]:hidden [&:has([data-phone-fullscreen])_[data-community-bar]]:hidden max-lg:[&:has([data-phone-fullscreen])_[data-community-inset]]:pb-0"
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 20)",
          "--header-height": "calc(var(--spacing) * 14)",
        } as React.CSSProperties
      }
    >
      <a href="#community-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:p-3">{t("skip")}</a>
      {/* The chat sizes itself to the screen under the header, so it keeps the plain rail without the inset margins. */}
      <IconRailSidebar variant={chatView ? "sidebar" : "inset"} items={items} isActive={isActive} label={label} home={{ href: "/account/communities", label: t("myCommunities") }}
        labels={{ navigation: t("navigation"), comingSoon: t("comingSoon"), soon: (name) => t("soon", { name }), many: t("manyItems"), badge: (item) => item.badge ? t(item.id === "chat" ? "unread" : "toReview", { count: item.badge }) : "" }} />
      <SidebarInset data-community-inset="" className={cn("min-w-0 overflow-hidden lg:pb-0", !chatView && "pb-[calc(5rem+env(safe-area-inset-bottom))]")}>
        <SiteHeader data-community-header="" title={name} subtitle={section ? label(section) : undefined} here={<HereNow presence={presence} className="text-muted-foreground truncate text-sm" />} className={cn(chatView && "hidden md:flex")}>
          {notifications && <NotificationBell slug={slug} unread={notifications.unread} prefs={notifications.prefs} />}
          {link && <div className="lg:hidden"><CommunityMenu slug={slug} base={base} link={link} /></div>}
        </SiteHeader>
        <div className="flex flex-1 flex-col">
          <div className="@container/main flex flex-1 flex-col gap-2">
            <main id="community-main" tabIndex={-1} className="min-w-0 flex-1 outline-none has-[[data-surface=sunken]]:bg-muted">
              <ChatUnreadContext.Provider value={setBadge}>{children}</ChatUnreadContext.Provider>
            </main>
          </div>
        </div>
      </SidebarInset>
      {/* Harvest-owned phone bar: every entry keeps a 44px target; on the narrowest phones the bar scrolls sideways instead of shrinking them. */}
      {!chatView && <nav data-community-bar="" aria-label={t("navigation")} className="fixed inset-x-0 bottom-0 z-40 grid overflow-x-auto border-t bg-background pt-1 pr-[calc(0.25rem+env(safe-area-inset-right))] pb-[calc(0.25rem+env(safe-area-inset-bottom))] pl-[calc(0.25rem+env(safe-area-inset-left))] lg:hidden" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(2.75rem, 1fr))` }}>
        {items.map((item) => <BarEntry key={item.id} item={item} active={isActive(item)} label={label(item)} />)}
      </nav>}
    </SidebarProvider>
  );
}

function SiteHeader({ title, subtitle, here, className, children, ...props }: { title: string; subtitle?: string; /** Phones: who is here now, shown in place of the section name (the bottom bar names the section). */ here?: React.ReactNode; className?: string; children?: React.ReactNode } & { [key: `data-${string}`]: string }) {
  return (
    <header {...props} className={cn("bg-muted text-foreground flex h-(--header-height) shrink-0 items-center", className)}>
      <div className="flex w-full min-w-0 items-center gap-2 px-4 lg:gap-4 lg:px-6">
        <div className="grid min-w-0 gap-0.5">
          <h1 className="truncate text-xl font-semibold">{title}</h1>
          {subtitle && <p className={cn("text-muted-foreground truncate text-sm", here && "max-lg:[&:has(+*_[data-community-here])]:hidden")}>
            {subtitle}
          </p>}
          {here && <div className="contents lg:hidden">{here}</div>}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {children}
        </div>
      </div>
    </header>
  );
}

/** One entry of the Harvest phone bar (not from the kit): icon, label from 640px, count. */
function BarEntry({ item, active, label }: { item: Item; active: boolean; label: string }) {
  const t = useTranslations("CommunityShell");
  const inner = <><span className="relative"><item.icon className="size-5" aria-hidden="true" />
    {item.badge ? <span className="absolute -top-1.5 -right-2.5 min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 font-medium text-primary-foreground" aria-hidden="true">{item.badge > 99 ? t("manyItems") : item.badge}</span> : null}</span>
    <span className="sr-only text-[11px] leading-tight sm:not-sr-only">{label}</span>
    {item.badge ? <span className="sr-only">{t(item.id === "chat" ? "unread" : "toReview", { count: item.badge })}</span> : null}</>;
  const classes = "flex min-h-11 min-w-11 flex-col items-center justify-center gap-1 rounded-md px-1 py-1.5 text-center";
  if (item.soon || !item.href) return <span aria-disabled="true" title={t("comingSoon")} className={cn(classes, "cursor-not-allowed text-muted-foreground/60")}>
    {inner}<span className="sr-only">{t("comingSoon")}</span></span>;
  return <Link href={item.href} aria-current={active ? "page" : undefined} prefetch={false}
    className={cn(classes, active ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>{inner}</Link>;
}
