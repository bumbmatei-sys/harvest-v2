/** Derived from Shadcn UI Kit item dashboard-shell4 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens), through the shared icon rail (icon-rail.tsx). Local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { IconRailSidebar, type RailItem } from "@/components/shell/icon-rail";
import { freeRail, type FreeRailId, type FreeRailItem } from "@/lib/navigation";

/** Which switched-off screens stay out of the rail (`personalAppGates`, read on the server). */
export type FreeRailGates = Readonly<Record<"connect" | "saved" | "churches" | "communities" | "tools", boolean>>;

/** Serving is listed only for a person with a shift now or ahead; asked after hydration where the screen is open, and a failed read lists nothing. */
function useServes(open: boolean) {
  const [serves, setServes] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void fetch("/api/account/serving", { cache: "no-store", signal: controller.signal }).then((response) => (response.ok ? response.json() : []))
      .then((shifts: { status: string }[]) => setServes(shifts.some((shift) => shift.status !== "recent"))).catch(() => undefined);
    return () => controller.abort();
  }, [open]);
  return serves;
}

/**
 * The signed-in member shell on desktop: the community shell's icon rail with everything the phone's dock and app grid reach (`freeRail` in the
 * navigation registry); each name is its tooltip. An item with no built page is shown disabled, as coming soon. Below 1024px the rail is hidden and the
 * page keeps the phone's header and dock, so this adds nothing on a phone.
 */
export function FreeMemberShell({ tab, gates, children }: { tab: FreeRailId; gates: FreeRailGates; children: React.ReactNode }) {
  const t = useTranslations("FreeShell"), nav = useTranslations("ComponentsAppShell");
  const pathname = usePathname(), serves = useServes(gates.tools);
  const shown = freeRail.filter((def: FreeRailItem) => !def.gate || (def.gate === "serving" ? serves : gates[def.gate]));
  // The page's own address decides what is open; a page outside the list (a course, a creator) marks the tab it was opened under.
  const active = shown.find((def) => def.href && (pathname === def.href || pathname.startsWith(`${def.href}/`)))?.id ?? tab;
  const rail = (end: boolean) => shown.filter((def) => Boolean(def.end) === end).map((def): RailItem => def.href ? { id: def.id, icon: def.icon, href: def.href } : { id: def.id, icon: def.icon, soon: true as const });
  const label = (item: RailItem) => nav(freeRail.find((def) => def.id === item.id)!.label as never) as string;
  return <SidebarProvider open persist={false} className="min-h-dvh max-lg:[&_[data-slot=sidebar]]:hidden" style={{ "--sidebar-width": "calc(var(--spacing) * 20)" } as React.CSSProperties}>
    <IconRailSidebar variant="inset" items={rail(false)} endItems={rail(true)} isActive={(item) => item.id === active} label={label} home={{ href: "/account/welcome", label: t("home") }}
      labels={{ navigation: t("navigation"), endNavigation: t("account"), comingSoon: t("comingSoon"), soon: (name) => t("soon", { name }), many: "99+", badge: () => "" }} />
    <SidebarInset className="min-w-0 overflow-hidden">{children}</SidebarInset>
  </SidebarProvider>;
}
