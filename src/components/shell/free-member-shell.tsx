/** Derived from Shadcn UI Kit item dashboard-shell4 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens), through the shared icon rail (icon-rail.tsx). Local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { LogOut, UserRound } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SidebarInset, SidebarMenuButton } from "@/components/ui/sidebar";
import { AppFrame } from "@/components/shell/app-frame";
import { IconRailSidebar, railButton, type RailItem } from "@/components/shell/icon-rail";
import { BibleIcon, CommunitiesIcon, DiscoverIcon, EventsIcon, LibraryIcon } from "@/lib/phone-icons";
import { signOut as signOutDevice } from "@/lib/sign-out";
import { cn } from "@/lib/utils";
import { freeRail, type FreeRailId } from "@/lib/navigation";

/** The phone's rounded monochrome icons for the rail (Home already is one). */
const railIcons: Partial<Record<FreeRailId, RailItem["icon"]>> = { discover: DiscoverIcon, library: LibraryIcon, bible: BibleIcon, events: EventsIcon, communities: CommunitiesIcon };

/**
 * The signed-in member shell on desktop: the community shell's icon rail with the free app's tabs, My communities and the profile (`freeRail` in the navigation registry). An item with no built page is shown disabled, as coming soon. Below 1024px the rail is hidden and the page keeps the phone's
 * top pill and bottom dock, so this wraps a page and adds nothing on a phone.
 */
export function FreeMemberShell({ tab, children }: { tab: FreeRailId; children: React.ReactNode }) {
  const t = useTranslations("FreeShell"), nav = useTranslations("ComponentsAppShell");
  const rail = freeRail.filter((def) => !def.end).map((def): RailItem => def.href ? { id: def.id, icon: railIcons[def.id] ?? def.icon, href: def.href } : { id: def.id, icon: railIcons[def.id] ?? def.icon, soon: true as const });
  const label = (item: RailItem) => nav(freeRail.find((def) => def.id === item.id)!.label);
  return <AppFrame scroll="page" open persist={false} className="min-h-dvh max-lg:[&_[data-slot=sidebar]]:hidden" style={{ "--sidebar-width": "calc(var(--spacing) * 20)" } as React.CSSProperties}>
    <IconRailSidebar variant="inset" items={rail} footer={<RailAccount active={tab === "profile"} />} isActive={(item) => item.id === tab} label={label} home={{ href: "/account/welcome", label: t("home") }}
      labels={{ navigation: t("navigation"), endNavigation: t("account"), comingSoon: t("comingSoon"), soon: (name) => t("soon", { name }), many: "99+", badge: () => "", more: t("more") }} />
    <SidebarInset className="min-w-0 max-lg:overflow-x-clip lg:overflow-hidden">{children}</SidebarInset>
  </AppFrame>;
}

/** The account button at the foot of the rail: the person's profile and Sign out. */
function RailAccount({ active }: { active: boolean }) {
  const t = useTranslations("FreeApp"), [failed, setFailed] = React.useState(false), [busy, setBusy] = React.useState(false);
  async function signOut() {
    setBusy(true); setFailed(false);
    try { const result = await signOutDevice(); if (result && !result.error) { window.location.replace("/discover"); return; } } catch { /* stays signed in */ }
    setBusy(false); setFailed(true);
  }
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><SidebarMenuButton className={cn(railButton, active && "bg-foreground/10 text-foreground")} aria-label={t("account")} disabled={busy} data-rail-account=""><UserRound className="size-5" aria-hidden="true" /></SidebarMenuButton></DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="end" className="min-w-48">
        <DropdownMenuItem asChild className="min-h-10 gap-3"><Link href="/account/profile" prefetch={false}><UserRound aria-hidden="true" />{t("profile")}</Link></DropdownMenuItem>
        <DropdownMenuItem className="min-h-10 gap-3" onSelect={() => void signOut()}><LogOut aria-hidden="true" />{t("signOut")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    {failed && <p role="alert" className="sr-only">{t("signOutFailed")}</p>}
  </>;
}
