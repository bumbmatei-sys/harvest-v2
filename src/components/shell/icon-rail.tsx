/** Derived from Shadcn UI Kit item dashboard-shell4 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens); extracted from community-shell.tsx for reuse by the member shell. Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import Link from "next/link";
import { Ellipsis } from "lucide-react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { HarvestLogo } from "@/components/brand/harvest-logo";

export type RailItem = { id: string; icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>; soon?: true; href?: string; badge?: number };
export type RailLabels = { navigation: string; /** The name of the pinned list when there is one. */ endNavigation?: string; comingSoon: string; /** The tooltip of a disabled item. */ soon: (name: string) => string; many: string; /** The spoken text of an item's count. */ badge: (item: RailItem) => string; /** The button holding the items that do not fit. */ more: string };

/** One rail button, the same everywhere: a 40px rounded square, no circle; the open page has one soft highlight. */
export const railButton = "relative size-10 justify-center rounded-xl text-muted-foreground hover:bg-foreground/5 data-[active=true]:bg-foreground/10! data-[active=true]:text-foreground";
/** A rail button and the 4px gap under it. */
const railStep = 44;

/** The kit's icon rail in an inset sidebar; shared by the community shell and the member shell. What does not fit sits under More, so nothing is cut off. */
export function IconRailSidebar({ items, endItems = [], footer, isActive, label, home, labels, ...props }: React.ComponentProps<typeof Sidebar> & { items: RailItem[]; /** Items pinned to the bottom of the rail. */ endItems?: RailItem[]; /** Drawn under them (the account menu). */ footer?: React.ReactNode; isActive: (item: RailItem) => boolean; label: (item: RailItem) => string; home: { href: string; label: string }; labels: RailLabels }) {
  const box = React.useRef<HTMLDivElement>(null), [room, setRoom] = React.useState(Number.POSITIVE_INFINITY);
  React.useEffect(() => {
    const node = box.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const measure = () => { if (node.clientHeight > 0) setRoom(Math.max(1, Math.floor((node.clientHeight + 4) / railStep))); };
    const observer = new ResizeObserver(measure);
    observer.observe(node); measure();
    return () => observer.disconnect();
  }, []);
  const fit = items.length <= room;
  const shown = fit ? items : items.slice(0, room - 1), rest = fit ? [] : items.slice(room - 1);
  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader className="py-4 md:items-center">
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
      <SidebarContent ref={box} className="justify-start overflow-hidden">
        <nav aria-label={labels.navigation}>
          <SidebarMenu className="items-center gap-1">
            {shown.map((item) => <SidebarMenuItem key={item.id}><RailLink item={item} active={isActive(item)} label={label} labels={labels} /></SidebarMenuItem>)}
            {rest.length > 0 && <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><SidebarMenuButton className={cn(railButton, rest.some(isActive) && "bg-foreground/10 text-foreground")} aria-label={labels.more} data-rail-more=""><Ellipsis className="size-5" aria-hidden="true" /></SidebarMenuButton></DropdownMenuTrigger>
                <DropdownMenuContent side="right" align="start" className="max-h-[70dvh] min-w-52">
                  {rest.map((item) => <DropdownMenuItem key={item.id} asChild={Boolean(item.href) && !item.soon} disabled={item.soon || !item.href} className="min-h-10 gap-3">
                    {item.href && !item.soon ? <Link href={item.href} prefetch={false} aria-current={isActive(item) ? "page" : undefined}><item.icon className="size-4" aria-hidden="true" />{label(item)}{item.badge ? <span className="ms-auto text-xs tabular-nums">{labels.badge(item)}</span> : null}</Link>
                      : <><item.icon className="size-4" aria-hidden="true" />{labels.soon(label(item))}</>}
                  </DropdownMenuItem>)}
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>}
          </SidebarMenu>
        </nav>
      </SidebarContent>
      {(endItems.length > 0 || footer) && <SidebarFooter className="items-center pb-4">
        {endItems.length > 0 && <nav aria-label={labels.endNavigation ?? labels.navigation}><SidebarMenu className="items-center gap-1">
          {endItems.map((item) => <SidebarMenuItem key={item.id}><RailLink item={item} active={isActive(item)} label={label} labels={labels} /></SidebarMenuItem>)}
        </SidebarMenu></nav>}
        {footer}
      </SidebarFooter>}
    </Sidebar>
  );
}

function RailLink({ item, active, label, labels }: { item: RailItem; active: boolean; label: (item: RailItem) => string; labels: RailLabels }) {
  const inner = <>
    <item.icon className="size-5" aria-hidden="true" />
    <span className="sr-only">
      {label(item)}
    </span>
    <RailBadge item={item} labels={labels} />
  </>;
  return item.soon || !item.href ? <SidebarMenuButton asChild tooltip={labels.soon(label(item))} className={cn(railButton, "cursor-not-allowed hover:bg-transparent hover:text-muted-foreground opacity-60")}>
    <span aria-disabled="true">{inner}<span className="sr-only">{labels.comingSoon}</span></span>
  </SidebarMenuButton> : <SidebarMenuButton asChild tooltip={label(item)} isActive={active} className={railButton}>
    <Link href={item.href} prefetch={false} aria-current={active ? "page" : undefined}>{inner}</Link>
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

