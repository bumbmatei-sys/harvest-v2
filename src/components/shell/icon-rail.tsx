/** Derived from Shadcn UI Kit item dashboard-shell4 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens); extracted from community-shell.tsx for reuse by the member shell. Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import Link from "next/link";

import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { HarvestLogo } from "@/components/brand/harvest-logo";
import { ScrollFade } from "@/components/shell/scroll-fade";
import { cn } from "@/lib/utils";

export type RailItem = { id: string; icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>; soon?: true; href?: string; badge?: number };
export type RailLabels = { navigation: string; /** The name of the pinned list when there is one. */ endNavigation?: string; comingSoon: string; /** The spoken name of a disabled item. */ soon: (name: string) => string; many: string; /** The spoken text of an item's count. */ badge: (item: RailItem) => string };

/** One rail entry: a round icon button with its name under it, the whole block one link (founder, 22 Dec 2026). The open one is filled. */
export const railEntry = "group/rail h-auto w-full group-data-[collapsible=icon]:size-auto! group-data-[collapsible=icon]:h-auto! group-data-[collapsible=icon]:w-full! group-data-[collapsible=icon]:px-0! group-data-[collapsible=icon]:py-0.5! flex-col items-center gap-1 overflow-visible rounded-xl p-0 py-0.5 [@media(max-height:959px)]:gap-0.5 [@media(max-height:959px)]:py-0! text-xs font-normal text-muted-foreground hover:bg-transparent hover:text-foreground active:bg-transparent data-[active=true]:bg-transparent! data-[active=true]:font-medium data-[active=true]:text-foreground";
/** The round button and the name of an entry. */
export function RailFace({ icon, name, active = false, children }: { icon: React.ReactNode; name: string; active?: boolean; children?: React.ReactNode }) {
  return <>
    <span className={cn("bg-background relative grid size-10 shrink-0 place-items-center rounded-full shadow-xs [&>svg]:size-5", active ? "bg-primary text-primary-foreground" : "text-muted-foreground group-hover/rail:text-foreground")}>
      {icon}{children}
    </span>
    <span className="block max-w-full truncate! leading-4">{name}</span>
  </>;
}

/** The kit's icon rail (round buttons, the open one filled) in an inset sidebar; shared by the community shell and the member shell. */
export function IconRailSidebar({ items, endItems = [], isActive, label, home, labels, footer, roomy = false, ...props }: React.ComponentProps<typeof Sidebar> & { /** Clear air between entries, at any height: the list scrolls instead (the personal rail, founder, 23 Dec 2026). */ roomy?: boolean; items: RailItem[]; /** Items pinned to the bottom of the rail (the profile). */ endItems?: RailItem[]; isActive: (item: RailItem) => boolean; label: (item: RailItem) => string; home: { href: string; label: string }; labels: RailLabels; /** Drawn under the pinned items. */ footer?: React.ReactNode }) {
  const list = (rows: RailItem[], name: string) => <nav aria-label={name}>
    <SidebarMenu className={cn("items-stretch px-0.5", roomy ? "gap-3" : "gap-0.5 [@media(max-height:959px)]:gap-0")}>
      {rows.map((item) => <SidebarMenuItem key={item.id}><RailLink item={item} active={isActive(item)} label={label} labels={labels} roomy={roomy} /></SidebarMenuItem>)}
    </SidebarMenu>
  </nav>;
  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader className="py-3 md:items-center [@media(max-height:959px)]:py-1">
        <SidebarMenu className="items-center">
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              className="text-primary hover:text-primary size-12 justify-center rounded-lg data-[slot=sidebar-menu-button]:p-1.5!"
            >
              <Link href={home.href} prefetch={false}>
                <HarvestLogo className="size-8" />
                <span className="sr-only">{home.label}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className="overflow-hidden">
        <ScrollFade current={items.find(isActive)?.id}>{list(items, labels.navigation)}</ScrollFade>
      </SidebarContent>
      {(endItems.length > 0 || footer) && <SidebarFooter className={cn("px-0.5 pb-2", roomy ? "gap-3 pt-3" : "gap-0.5")}>{endItems.length > 0 && list(endItems, labels.endNavigation ?? labels.navigation)}{footer}</SidebarFooter>}
    </Sidebar>
  );
}

/** A roomy entry keeps 4px between its circle and its name, also on a low window. */
export const railEntryRoomy = "gap-1! py-0.5!";

function RailLink({ item, active, label, labels, roomy }: { item: RailItem; active: boolean; label: (item: RailItem) => string; labels: RailLabels; roomy: boolean }) {
  if (item.soon || !item.href) return <SidebarMenuButton asChild className={cn(railEntry, roomy && railEntryRoomy, "cursor-not-allowed opacity-60 hover:text-muted-foreground")}>
    <span aria-disabled="true"><RailFace icon={<item.icon aria-hidden="true" />} name={label(item)} /><span className="sr-only">{labels.comingSoon}</span></span>
  </SidebarMenuButton>;
  return <SidebarMenuButton asChild isActive={active} className={cn(railEntry, roomy && railEntryRoomy)}>
    <Link href={item.href} prefetch={false} aria-current={active ? "page" : undefined}>
      <RailFace icon={<item.icon aria-hidden="true" />} name={label(item)} active={active}><RailBadge item={item} labels={labels} /></RailFace>
    </Link>
  </SidebarMenuButton>;
}

/** The count on a rail icon (chat unread, items to review), with its own spoken text. */
function RailBadge({ item, labels }: { item: RailItem; labels: RailLabels }) {
  if (!item.badge) return null;
  return <>
    <span aria-hidden="true" className="bg-primary text-primary-foreground ring-background absolute -top-1 -right-1 min-w-4 rounded-full px-1 text-center text-xs leading-4 font-medium ring-2">{item.badge > 99 ? labels.many : item.badge}</span>
    <span className="sr-only">{labels.badge(item)}</span>
  </>;
}

