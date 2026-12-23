/** Derived from Shadcn UI Kit item dashboard-shell4 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens); extracted from community-shell.tsx for reuse by the member shell. Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import Link from "next/link";
import { type LucideIcon } from "lucide-react";

import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { HarvestLogo } from "@/components/brand/harvest-logo";

export type RailItem = { id: string; icon: LucideIcon; soon?: true; href?: string; badge?: number };
export type RailLabels = { navigation: string; /** The name of the pinned list when there is one. */ endNavigation?: string; comingSoon: string; /** The tooltip of a disabled item. */ soon: (name: string) => string; many: string; /** The spoken text of an item's count. */ badge: (item: RailItem) => string };

/** The kit's icon rail (round buttons, the open one filled) in an inset sidebar; shared by the community shell and the member shell. */
export function IconRailSidebar({ items, endItems = [], endSlot, isActive, label, home, labels, ...props }: React.ComponentProps<typeof Sidebar> & { items: RailItem[]; /** Items pinned to the bottom of the rail (the profile). */ endItems?: RailItem[]; /** A control of the host's own pinned under them (the free app's account menu). */ endSlot?: React.ReactNode; isActive: (item: RailItem) => boolean; label: (item: RailItem) => string; home: { href: string; label: string }; labels: RailLabels }) {
  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader className="py-6 md:items-center">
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
      <SidebarContent className="justify-start">
        <NavMain items={items} isActive={isActive} label={label} navLabel={labels.navigation} labels={labels} />
      </SidebarContent>
      {(endItems.length > 0 || endSlot) && <SidebarFooter className="pb-6">
        {endItems.length > 0 && <NavMain items={endItems} isActive={isActive} label={label} navLabel={labels.endNavigation ?? labels.navigation} labels={labels} />}
        {endSlot}
      </SidebarFooter>}
    </Sidebar>
  );
}

function NavMain({ items, isActive, label, labels, navLabel }: { items: RailItem[]; isActive: (item: RailItem) => boolean; label: (item: RailItem) => string; labels: RailLabels; navLabel: string }) {
  return (
    <nav aria-label={navLabel}>
      <SidebarGroup className="px-0">
        <SidebarGroupContent>
          <SidebarMenu className="items-center gap-4">
            {items.map((item) => {
              const inner = <>
                <item.icon className="size-5" aria-hidden="true" />
                <span className="sr-only">
                  {label(item)}
                </span>
                <RailBadge item={item} labels={labels} />
              </>;
              return (
                <SidebarMenuItem key={item.id}>
                  {item.soon || !item.href ? <SidebarMenuButton
                    asChild
                    tooltip={labels.soon(label(item))}
                    className="bg-background text-muted-foreground hover:bg-background hover:text-muted-foreground relative size-10 cursor-not-allowed justify-center rounded-full shadow-xs"
                  >
                    <span aria-disabled="true">{inner}<span className="sr-only">{labels.comingSoon}</span></span>
                  </SidebarMenuButton> : <SidebarMenuButton
                    asChild
                    tooltip={label(item)}
                    isActive={isActive(item)}
                    className="bg-background text-muted-foreground hover:bg-background data-[active=true]:bg-primary! data-[active=true]:text-primary-foreground data-[active=true]:hover:bg-primary! relative size-10 justify-center rounded-full shadow-xs"
                  >
                    <Link href={item.href} prefetch={false} aria-current={isActive(item) ? "page" : undefined}>{inner}</Link>
                  </SidebarMenuButton>}
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </nav>
  );
}


/** The count on a rail icon (chat unread, items to review), with its own spoken text. */
function RailBadge({ item, labels }: { item: RailItem; labels: RailLabels }) {
  if (!item.badge) return null;
  return <>
    <span aria-hidden="true" className="bg-primary text-primary-foreground ring-background absolute -top-1 -right-1 min-w-4 rounded-full px-1 text-center text-xs leading-4 font-medium ring-2">{item.badge > 99 ? labels.many : item.badge}</span>
    <span className="sr-only">{labels.badge(item)}</span>
  </>;
}

