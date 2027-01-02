"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { dockDotClass, dockFadeClass, dockPanelClass, dockRootClass, dockRowClass, dockSelectionClass, dockTabClass } from "@/components/phone-nav/dock-look";
import { onDockIntent } from "@/components/phone-nav/dock-intent";
import { useDockMotion } from "@/components/phone-nav/dock-motion";
import { resetScrollChrome, useScrollChrome } from "@/components/phone-nav/scroll-chrome";
import { GlassRim } from "@/components/ui/glass-rim";
import { GlassSelection } from "@/components/ui/glass-selection";
import { ConnectIcon, EventsIcon, ForumIcon, HomeIcon, InboxMark } from "@/lib/phone-icons";
import { cn } from "@/lib/utils";

export type CommunityDockTab = { id: "home" | "chat" | "forum" | "events" | "messages"; href: string; active: boolean; unread: boolean };
const icons = { home: HomeIcon, chat: ConnectIcon, forum: ForumIcon, events: EventsIcon, messages: InboxMark };

/**
 * A community's bar on phones: the main app's dock (same pill, height, inset, shadow and soft blue mark), icons only. The screen's own create button
 * sits in the round place beside it; the pill is narrower only while there is one.
 */
export function CommunityPhoneDock({ tabs }: { tabs: CommunityDockTab[] }) {
  const t = useTranslations("CommunityPhone"), pathname = usePathname();
  useScrollChrome();
  React.useEffect(() => { resetScrollChrome(); }, [pathname]);
  const panel = React.useRef<HTMLDivElement>(null), row = React.useRef<HTMLElement>(null);
  useDockMotion("community", panel, row);
  return <div data-community-phone-bar="" data-phone-dock="" data-unified-dock="" className={cn(dockRootClass, "[[data-community-dock]:has([data-dock-create])_&]:pr-[calc(83px+env(safe-area-inset-right))]")}>
      <div aria-hidden="true" data-phone-dock-fade="" className={cn("absolute inset-x-0 bottom-0 -z-10", dockFadeClass)} />
      <div ref={panel} data-app-dock-panel="" className={cn(dockPanelClass, "rounded-[31px] bg-[var(--hv-dock)]")}>
        <GlassRim />
        <nav ref={row} aria-label={t("barLabel")} data-phone-tabs="" className={dockRowClass}>
          <GlassSelection scrub onIntent={onDockIntent} items="[data-dock-chosen]" remember="dock" className={dockSelectionClass} />
          {tabs.map((tab) => { const Icon = icons[tab.id]; return <Link key={tab.id} href={tab.href} prefetch={false} aria-label={t(`bar.${tab.id}`)} aria-current={tab.active ? "page" : undefined}
            data-community-tab={tab.id} data-dock-chosen={tab.active ? "" : undefined} className={dockTabClass(tab.active)}>
            <Icon aria-hidden="true" className="size-[23px] stroke-[1.75]" />{tab.unread && !tab.active && <><span aria-hidden="true" data-unread-dot="" className={dockDotClass} /><span className="sr-only">{t("unread")}</span></>}</Link>; })}
        </nav>
      </div>
  </div>;
}
