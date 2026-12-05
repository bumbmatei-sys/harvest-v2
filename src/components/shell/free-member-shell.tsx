/** Derived from Shadcn UI Kit item dashboard-shell4 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens), through the shared icon rail (icon-rail.tsx). Local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { IconRailSidebar, type RailItem } from "@/components/shell/icon-rail";
import { freeTabs, type FreeTabId } from "@/lib/navigation";

/**
 * The signed-in member shell on desktop: the community shell's icon rail with the free app's five tabs (Home, Discover, Library, Bible, Events, from `freeTabs`,
 * the same definition the phone dock uses). A tab with no built page is shown as coming soon. Below 1024px the rail is hidden and the page keeps the phone's
 * top pill and bottom dock, so this wraps a page and adds nothing on a phone.
 */
export function FreeMemberShell({ tab, children }: { tab: FreeTabId; children: React.ReactNode }) {
  const t = useTranslations("FreeShell"), nav = useTranslations("ComponentsAppShell");
  const items: (RailItem & { tab: FreeTabId })[] = freeTabs.map((def) => {
    const href = def.sections.flatMap((section) => section.pages).find((page) => page.href !== null)?.href ?? undefined;
    return href ? { id: def.id, tab: def.id, icon: def.icon, href: def.id === "discover" ? "/discover" : href } : { id: def.id, tab: def.id, icon: def.icon, soon: true as const };
  });
  const label = (item: RailItem) => nav(freeTabs.find((def) => def.id === item.id)!.label);
  return <SidebarProvider open persist={false} className="min-h-dvh max-lg:[&_[data-slot=sidebar]]:hidden" style={{ "--sidebar-width": "calc(var(--spacing) * 20)" } as React.CSSProperties}>
    <IconRailSidebar variant="inset" items={items} isActive={(item) => item.id === tab} label={label} home={{ href: "/account/welcome", label: t("home") }}
      labels={{ navigation: t("navigation"), comingSoon: t("comingSoon"), many: "99+", badge: () => "" }} />
    <SidebarInset className="min-w-0 overflow-hidden">{children}</SidebarInset>
  </SidebarProvider>;
}
