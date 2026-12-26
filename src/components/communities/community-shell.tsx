/** Derived from Shadcn UI Kit item dashboard-shell4 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { AboutIcon, ConnectIcon, CoursesIcon, EventsIcon, ForumIcon, InboxMark, LiveIcon, ModerationIcon, PeopleIcon, PointsIcon, StoreIcon, ProfileIcon } from "@/lib/phone-icons";
import { AppFrame } from "@/components/shell/app-frame";
import * as React from "react";
import { GlassSelection } from "@/components/ui/glass-selection";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { CalendarDays, Ellipsis, GraduationCap, Info, LayoutList, MessageCircle, MessagesSquare, Package, RadioTower, ShieldCheck, Trophy, Users, type LucideIcon } from "lucide-react";

import { SidebarInset } from "@/components/ui/sidebar";
import { IconRailSidebar, type RailItem } from "@/components/shell/icon-rail";
import { NotificationBell } from "@/components/communities/notification-bell";
import { CommunityMenu } from "@/components/communities/community-menu";
import { HereNow, useCommunityPresence } from "@/components/communities/community-presence";
import { CommunityEmbedScope } from "@/components/communities/community-embed";
import { PillRow } from "@/components/phone-nav/page-pills";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { FreeAccountMenu } from "@/components/phone-nav/free-account-menu";
import { resetScrollChrome, useScrollChrome } from "@/components/phone-nav/scroll-chrome";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { NotificationPrefs } from "@/lib/notifications";
import { usePolling } from "@/hooks/use-polling";
import { chatUnreadTotal, type ChatChannel } from "@/lib/chat-view";
import { cn } from "@/lib/utils";
import { useCommunityReturn } from "@/components/communities/community-return";
import { CommunityPhoneProvider, PhoneBar, PhoneHeader, type PhoneConfig } from "@/components/communities/phone/phone-chrome";
import type { CommunityPhone } from "@/server/community-phone";
import { HarvestLogo } from "@/components/brand/harvest-logo";

const ChatUnreadContext = createContext<(count: number) => void>(() => {});
export function useChatUnreadBadge() { return useContext(ChatUnreadContext); }

/** The rail's icons: the phone's rounded set, so no entry keeps the old pointed one. */
const railIcons: Partial<Record<string, RailItem["icon"]>> = { chat: ConnectIcon, live: LiveIcon, forum: ForumIcon, classroom: CoursesIcon, events: EventsIcon, products: StoreIcon, members: PeopleIcon, points: PointsIcon, messages: InboxMark, about: AboutIcon, moderation: ModerationIcon };
type Item = RailItem & { match?: string[] };
/** Inside the ministry app (founder, 6 Dec 2026): the community's address under the ministry, where its member screens open in the ministry shell. */
export type CommunityEmbed = { base: string };

/**
 * Member layout for a community (C09): the kit's icon rail (round buttons, the primary one active) in an inset sidebar and its
 * site header with the community name, the current section and the notification bell. Below 1024px the rail is the Harvest bottom bar.
 * A page that marks an element `data-phone-fullscreen` (a detail screen with its own back bar) also gets no header and no bottom bar on phones.
 * `chatView` makes the chat full screen on phones, like a messaging app: no header and no bottom bar (the chat supplies its own back control), except while the
 * page marks `data-community-chrome` (the channel list, Eden 30): then the community header and the dock show, and an open conversation is full screen again.
 */
export function CommunityShell({ notes = false, phone = null, canManage = false, canSetUp = false, slug, name, chat = false, events = false, shelf = false, points = false, live = false, chatView = false, initialChatUnread = 0, moderation = null, notifications, embed, link, canLeave = false, invite = false, account, children }: { /** The signed-in person and the menu style, for the account button. */ account: { name: string; unified: boolean }; /** The Notes screen is open here (the account menu). */ notes?: boolean; /** M20: members can copy their own invite link (the owners turned member links on). */ invite?: boolean; slug: string; name: string; /** Phones: Leave community in the community menu (active members other than the owner). */ canLeave?: boolean; /** Phones (founder mockup): the member bundle the header, bar, sheets and Overview read; without it phones keep the earlier header and dock. */ phone?: CommunityPhone | null; /** Hosts: Manage products in the phone menu. */ canManage?: boolean; /** Phones: "Manage community" in the menu, for who may set it up in its ministry. */ canSetUp?: boolean; /** M20: the community page address the community menu copies; leave it out while the community is not published. */ link?: string; chat?: boolean; events?: boolean; /** Community Live: a stream is scheduled, live or recent (behind the Live gate). */ live?: boolean; /** C13/C16: the Classroom and Products tabs (free catalogue gate). */ shelf?: boolean; /** C19: the Points tab (members while points are on; hosts always, so they can turn them on). */ points?: boolean; chatView?: boolean; initialChatUnread?: number; moderation?: number | null; notifications?: { unread: number; prefs: NotificationPrefs };
  /** Desktop inside the ministry app: no rail, header or phone bar of its own; the community's name, its sections as pills and the screen, in the ministry shell. */
  embed?: CommunityEmbed; children: React.ReactNode }) {
  const t = useTranslations("CommunityShell"), pathname = usePathname(), own = `/communities/${slug}`, base = embed?.base ?? own;
  const [badge, setBadge] = useState(initialChatUnread), [dmBadge, setDmBadge] = useState(0);
  // Back goes to the ministry page the person came from on a phone (Joined or Discover), else My communities in the free app.
  const back = useCommunityReturn(slug), backLabel = t(back.ministry ? "backToMinistry" : "myCommunities");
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
        const data: { channels: ChatChannel[]; dm?: { unreadConversations?: number } } = await response.json();
        if (!signal.aborted) { etag.current = { slug, tag: response.headers.get("ETag") }; setBadge(chatUnreadTotal(data.channels)); setDmBadge(data.dm?.unreadConversations ?? 0); }
      }
      return response;
    },
    onStop: () => { setBadge(0); setDmBadge(0); },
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
    const pills = items.filter((item) => item.href && !item.soon).map((item) => ({ id: item.id, href: item.href!, icon: item.icon as LucideIcon, active: isActive(item),
      label: item.badge && item.id !== "chat" ? `${label(item)} ${item.badge > 99 ? t("manyItems") : item.badge}` : label(item) }));
    return <CommunityEmbedScope slug={slug} base={embed.base}>
      <div className="space-y-4" data-community-embed-header="">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid min-w-0 gap-0.5">
            <h1 className="text-page-title truncate font-semibold tracking-tight">{name}</h1>
            {section && <p className="text-muted-foreground truncate text-sm">{label(section)}</p>}
          </div>
          {/* The ministry shell already has its bell above: the community's own list opens from words, not a second bell. */}
          {notifications && <NotificationBell words slug={slug} unread={notifications.unread} prefs={notifications.prefs} />}
        </div>
        <PillRow id={`community-${slug}`} label={t("navigation")} items={pills} className="w-fit max-w-full" />
      </div>
      <div id="community-main" tabIndex={-1} className="mt-6 min-w-0 outline-none">
        <ChatUnreadContext.Provider value={setBadge}>{children}</ChatUnreadContext.Provider>
      </div>
    </CommunityEmbedScope>;
  }

  // Phones (founder mockup): the header, tabs, bar and sheets of docs/design/communities-phone; the rest of this file is the desktop shell and the fallback without the member bundle.
  const config: PhoneConfig | null = phone ? { ...phone, slug, name, base, chat, events, link, invite, canLeave, canManage, canSetUp, back: { href: back.href, label: backLabel }, chatBadge: badge, messagesBadge: dmBadge, moderation, classroom: shelf, live, points, notifications } : null;
  const sectionId = pathname.split("/")[3] ?? null;
  // One event is a full screen on a phone (drawn): its cover and round buttons stand in for the community's header and bar.
  const fullScreen = sectionId === "events" && Boolean(pathname.split("/")[4]);
  // Moderation and Points are drawn without the community's bar; their header has Back.
  const noBar = fullScreen || sectionId === "moderation" || sectionId === "points";
  return (
    <CommunityPhoneProvider config={config}>
    <AppFrame
      scroll={chatView ? "pane" : "page"}
      open
      persist={false}
      data-community-dock=""
      className={cn("min-h-dvh pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] max-lg:[&:has([data-phone-fullscreen])_[data-community-header]]:hidden [&:has([data-phone-fullscreen])_[data-community-bar]]:hidden max-lg:[&:has([data-phone-fullscreen])_[data-community-phone-header]]:hidden [&:has([data-phone-fullscreen])_[data-community-phone-bar]]:hidden max-lg:[&:has([data-phone-fullscreen])_[data-community-inset]]:pb-0", chatView && "max-lg:[&:not(:has([data-community-chrome]))_[data-community-header]]:hidden [&:not(:has([data-community-chrome]))_[data-community-bar]]:hidden max-lg:[&:not(:has([data-community-chrome]))_[data-community-phone-header]]:hidden [&:not(:has([data-community-chrome]))_[data-community-phone-bar]]:hidden max-lg:[&:not(:has([data-community-chrome]))_[data-community-inset]]:pb-0")}
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 24)",
          "--header-height": "calc(var(--spacing) * 14)",
        } as React.CSSProperties
      }
    >
      <a href="#community-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:p-3">{t("skip")}</a>
      {/* The chat sizes itself to the screen under the header, so it keeps the plain rail without the inset margins. */}
      <IconRailSidebar roomy variant="inset" items={items.map((item) => ({ ...item, icon: railIcons[item.id] ?? item.icon }))} isActive={isActive} label={label} home={{ href: back.href, label: backLabel }} endItems={[{ id: "profile", href: "/account/profile", icon: ProfileIcon }]}
        labels={{ navigation: t("navigation"), endNavigation: t("items.profile"), comingSoon: t("comingSoon"), soon: (name) => t("soon", { name }), many: t("manyItems"), badge: (item) => item.badge ? t(item.id === "chat" ? "unread" : "toReview", { count: item.badge }) : "" }} />
      <SidebarInset data-community-inset="" className="min-w-0 max-lg:overflow-x-clip lg:overflow-hidden pb-[calc(5rem+env(safe-area-inset-bottom))] max-lg:has-[[data-surface=sunken]]:bg-muted lg:pb-0">
        {config && !fullScreen && <PhoneHeader section={sectionId} />}
        <SiteHeader data-community-header="" className={config ? "max-lg:hidden" : undefined} title={name} subtitle={section ? label(section) : undefined}
          phone={<>
            <PhoneRoundButton asChild label={backLabel} className="-ms-1.5"><Link href={back.href} prefetch={false}><HarvestLogo className="size-[18px] text-primary" /></Link></PhoneRoundButton>
            <div className="min-w-0 flex-1"><CommunityMenu slug={slug} base={base} link={link} name={name} canLeave={canLeave} invite={invite} here={<HereNow presence={presence} className="text-muted-foreground -mt-1 truncate text-xs" />} /></div>
          </>}
          actions={<>
            {notifications && <NotificationBell slug={slug} unread={notifications.unread} prefs={notifications.prefs} />}
            <div className="lg:hidden"><FreeAccountMenu signedIn returnTo={pathname} name={account.name} initial={account.unified} notes={notes} /></div>
          </>} />
        <div className="flex flex-1 flex-col">
          <div className="@container/main flex flex-1 flex-col gap-2">
            <main id="community-main" tabIndex={-1} data-density="compact" className="min-w-0 flex-1 outline-none has-[[data-surface=sunken]]:bg-muted">
              <ChatUnreadContext.Provider value={setBadge}>{children}</ChatUnreadContext.Provider>
            </main>
          </div>
        </div>
      </SidebarInset>
      {/* Phones (Eden 25; founder 11 Dec 2026, small like Instagram): a floating icon-only dock, Chat, Forum, Events, Messages and More for the other sections. */}
      {noBar && config ? null : fullScreen ? null : config ? <PhoneBar section={sectionId} /> : <CommunityDock items={items} isActive={isActive} label={label} />}
    </AppFrame>
    </CommunityPhoneProvider>
  );
}

function SiteHeader({ title, subtitle, phone, actions, className, ...props }: { title: string; subtitle?: string; /** Below lg: the community's name with its menu and who is here now (Eden 21/25). */ phone: React.ReactNode; actions: React.ReactNode; className?: string } & { [key: `data-${string}`]: string }) {
  return (
    <header {...props} className={cn("bg-muted text-foreground flex h-(--header-height) shrink-0 items-center", className)}>
      <div className="flex w-full min-w-0 items-center gap-2 px-4 lg:gap-4 lg:px-6">
        <div className="hidden min-w-0 gap-0.5 lg:grid">
          <h1 className="truncate text-xl font-semibold">{title}</h1>
          {subtitle && <p className="text-muted-foreground truncate text-sm">{subtitle}</p>}
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-1.5 lg:hidden">{phone}</div>
        <div className="ml-auto flex shrink-0 items-center gap-1 lg:gap-2">
          {actions}
        </div>
      </div>
    </header>
  );
}

const dockIds = ["chat", "forum", "events", "messages"];
/**
 * The phone dock (Harvest-owned; toggle6's PhoneTabBar surface and sizes, approved 2026-12-01, founder 11 Dec 2026 "small like Instagram"): a floating
 * pill with icons only (each label for screen readers), Chat, Forum, Events and Messages when they are on, then More with the community's other sections
 * (the shared DropdownMenu, opening upwards). The whole 44px row is the tap target; the open tab is the outline icon on a soft 56 x 30 selection pill.
 * Sections that are not on yet are left out on phones.
 */
function CommunityDock({ items, isActive, label }: { items: Item[]; isActive: (item: Item) => boolean; label: (item: Item) => string }) {
  const t = useTranslations("CommunityShell");
  const live = items.filter((item) => item.href && !item.soon);
  const tabs = live.filter((item) => dockIds.includes(item.id)), more = live.filter((item) => !dockIds.includes(item.id));
  const moreActive = more.some(isActive), moreBadge = more.reduce((sum, item) => sum + (item.badge ?? 0), 0);
  const tab = "group flex h-11 w-full min-w-0 select-none items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 text-control-muted hover:text-control-foreground data-[state=on]:text-control-foreground";
  const pill = "relative flex h-[30px] w-14 items-center justify-center rounded-full transition-colors group-data-[state=on]:bg-control-selected group-data-[state=on]:shadow-[inset_0_0_0_1px_var(--control-ring)]";
  const count = (value: number) => value > 99 ? t("manyItems") : value;
  // Scrolling down slides this bar away and the community's bottom buttons (data-scroll-chrome="bottom": the forum pencil, the chat and message +)
  // down into its place; scrolling up brings them back (founder, 12 Dec 2026; the shared phone scroll chrome, globals.css). A new page starts shown.
  useScrollChrome();
  const pathname = usePathname();
  useEffect(() => { resetScrollChrome(); }, [pathname]);
  return <nav data-community-bar="" aria-label={t("navigation")} className="fixed inset-x-0 bottom-0 z-40 px-[calc(0.75rem+env(safe-area-inset-right))] pb-[calc(0.75rem+env(safe-area-inset-bottom))] pl-[calc(0.75rem+env(safe-area-inset-left))] lg:hidden">
    <ul className="relative mx-auto flex h-11 max-w-sm items-center rounded-full border border-control-border bg-control/95 px-[5px] shadow-md backdrop-blur supports-[backdrop-filter]:bg-control/80">
      <GlassSelection as="li" items='[data-state="on"][data-community-tab]' className="bg-control-selected shadow-[inset_0_0_0_1px_var(--control-ring)]" />
      {tabs.map((item) => { const active = isActive(item); return <li key={item.id} className="min-w-0 flex-1">
        <Link href={item.href!} prefetch={false} aria-current={active ? "page" : undefined} data-state={active ? "on" : "off"} data-community-tab={item.id} className={tab}>
          <span data-glass-target="" className={pill}><item.icon className="size-[18px]" aria-hidden="true" />
            {item.badge ? <span className="absolute -top-2 right-0.5 min-w-[18px] rounded-full bg-primary px-1 text-center text-xs leading-[18px] font-medium text-primary-foreground" aria-hidden="true">{count(item.badge)}</span> : null}</span>
          <span className="sr-only">{label(item)}</span>
          {item.badge ? <span className="sr-only">{t(item.id === "chat" ? "unread" : "toReview", { count: item.badge })}</span> : null}
        </Link></li>; })}
      {more.length > 0 && <li className="min-w-0 flex-1"><DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild><button type="button" data-state={moreActive ? "on" : "off"} data-community-tab="more" className={tab}>
          <span data-glass-target="" className={pill}><Ellipsis className="size-[18px]" aria-hidden="true" />
            {moreBadge > 0 && <span className="absolute top-0.5 right-3 size-2 rounded-full bg-primary" aria-hidden="true" />}</span>
          <span className="sr-only">{t("more")}</span>
          {moreBadge > 0 && <span className="sr-only">{t("toReview", { count: moreBadge })}</span>}
        </button></DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="end" sideOffset={8} collisionPadding={8} className="w-max min-w-48 rounded-2xl p-1.5">
          {more.map((item) => <DropdownMenuItem key={item.id} asChild className="min-h-11 gap-3 rounded-xl px-3 text-sm">
            <Link href={item.href!} prefetch={false} aria-current={isActive(item) ? "page" : undefined}><item.icon aria-hidden="true" className="opacity-60" />{label(item)}
              {item.badge ? <span className="ms-auto min-w-5 rounded-full bg-primary px-1.5 text-center text-xs leading-5 text-primary-foreground">{count(item.badge)}<span className="sr-only"> {t("toReview", { count: item.badge })}</span></span> : null}</Link>
          </DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu></li>}
    </ul>
  </nav>;
}
