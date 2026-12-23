/** Derived from Shadcn UI Kit item dashboard-shell4 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens), through the shared icon rail (icon-rail.tsx). Local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { IconRailSidebar, type RailItem } from "@/components/shell/icon-rail";
import { freeRail, type FreeRailId } from "@/lib/navigation";
import { AccountMenu } from "@/components/account-menu";
import { usePersonalViewer, type PersonalViewer } from "@/components/account/personal-settings";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useMyMinistries } from "@/components/phone-nav/use-my-ministries";

/**
 * The signed-in member shell on desktop: the community shell's icon rail with the free app's tabs, My communities and the profile (`freeRail` in the navigation registry). An item with no built page is shown disabled, as coming soon. Below 1024px the rail is hidden and the page keeps the phone's
 * top pill and bottom dock, so this wraps a page and adds nothing on a phone.
 */
export function FreeMemberShell({ tab, children }: { tab: FreeRailId; children: React.ReactNode }) {
  const t = useTranslations("FreeShell"), nav = useTranslations("ComponentsAppShell");
  const rail = (end: boolean) => freeRail.filter((def) => Boolean(def.end) === end).map((def): RailItem => def.href ? { id: def.id, icon: def.icon, href: def.href } : { id: def.id, icon: def.icon, soon: true as const });
  const label = (item: RailItem) => nav(freeRail.find((def) => def.id === item.id)!.label);
  // The profile button is the account menu (switch ministry, Settings, Help, sign out), as in the ministry app.
  const viewer = usePersonalViewer();
  // The rail exists from 1024px: below that its menu is not drawn, so a phone does not load the ministry list for it.
  const wide = useMediaQuery("(min-width: 1024px)");
  return <SidebarProvider open persist={false} className="min-h-dvh max-lg:[&_[data-slot=sidebar]]:hidden" style={{ "--sidebar-width": "calc(var(--spacing) * 20)" } as React.CSSProperties}>
    <IconRailSidebar variant="inset" items={rail(false)} endItems={viewer ? rail(true).filter((item) => item.id !== "profile") : rail(true)} endSlot={viewer && wide && <FreeRailAccount viewer={viewer} />} isActive={(item) => item.id === tab} label={label} home={{ href: "/account/welcome", label: t("home") }}
      labels={{ navigation: t("navigation"), endNavigation: t("account"), comingSoon: t("comingSoon"), soon: (name) => t("soon", { name }), many: "99+", badge: () => "" }} />
    <SidebarInset className="min-w-0 max-lg:overflow-x-clip lg:overflow-hidden">{children}</SidebarInset>
  </SidebarProvider>;
}

/** The ministries are read once the shell is up, so the menu opens with them. */
function FreeRailAccount({ viewer }: { viewer: PersonalViewer }) {
  const { ministries } = useMyMinistries(true);
  return <div className="flex justify-center" data-free-rail-account=""><AccountMenu email={viewer.email} name={viewer.name || viewer.email} ministries={ministries ?? []} busy={viewer.busy} onSignOut={viewer.signOut} /></div>;
}
