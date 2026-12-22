/** Derived from Shadcn UI Kit item dashboard-shell4 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens), through the shared icon rail (icon-rail.tsx). Local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { LogOut } from "lucide-react";
import { SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider } from "@/components/ui/sidebar";
import { IconRailSidebar, type RailItem } from "@/components/shell/icon-rail";
import { signOut } from "@/lib/sign-out";
import { freeRail, type FreeRailId, type FreeRailItem } from "@/lib/navigation";

/** Which switched-off screens stay out of the rail (`personalAppGates`, read on the server). */
export type FreeRailGates = Readonly<Record<"connect" | "saved" | "churches" | "communities" | "tools", boolean>>;

/** The answer of this visit, so moving between pages does not ask again. */
let servesThisVisit: boolean | null = null;
/**
 * Serving is listed only for a person with a shift now or ahead. Asked after hydration, only where the rail is drawn (from 1024px; phones reach serving
 * from Home) and where the screen is open; a failed read lists nothing and is asked again on the next page.
 */
function useServes(open: boolean) {
  const [serves, setServes] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    const wide = window.matchMedia("(min-width: 1024px)"), controller = new AbortController();
    let asked = false;
    // A window widened to the rail's size asks then.
    const ask = () => {
      if (!wide.matches || asked) return;
      asked = true;
      if (servesThisVisit !== null) { setServes(servesThisVisit); return; }
      void fetch("/api/account/serving", { cache: "no-store", signal: controller.signal }).then((response) => (response.ok ? response.json() : null))
        .then((shifts: { status: string }[] | null) => { if (!shifts) return; servesThisVisit = shifts.some((shift) => shift.status !== "recent"); setServes(servesThisVisit); }).catch(() => undefined);
    };
    queueMicrotask(ask);
    wide.addEventListener("change", ask);
    return () => { wide.removeEventListener("change", ask); controller.abort(); };
  }, [open]);
  return serves;
}

/**
 * The signed-in member shell on desktop: the community shell's icon rail with everything the phone's dock and app grid reach (`freeRail` in the
 * navigation registry); each name is its tooltip. An item with no built page is shown disabled, as coming soon. Below 1024px the rail is hidden and the
 * page keeps the phone's header and dock, so this adds nothing on a phone.
 */
/** Sign out, under the profile at the foot of the rail. */
function RailSignOut() {
  const t = useTranslations("Invitations"), [busy, setBusy] = React.useState(false);
  async function leave() {
    setBusy(true);
    try {
      const result = await signOut();
      if (result === null || result.error) return;
      window.location.replace("/resources/start");
    } catch { /* The button stays, so the person can try again. */ } finally { setBusy(false); }
  }
  return <SidebarMenu className="items-center"><SidebarMenuItem>
    <SidebarMenuButton tooltip={t("signOut")} disabled={busy} onClick={() => void leave()} data-rail-sign-out="" className="bg-background text-muted-foreground relative size-10 justify-center rounded-full shadow-xs">
      <LogOut className="size-5" aria-hidden="true" /><span className="sr-only">{t("signOut")}</span>
    </SidebarMenuButton>
  </SidebarMenuItem></SidebarMenu>;
}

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
      footer={<RailSignOut />} labels={{ navigation: t("navigation"), endNavigation: t("account"), comingSoon: t("comingSoon"), soon: (name) => t("soon", { name }), many: "99+", badge: () => "" }} />
    <SidebarInset className="min-w-0 overflow-hidden">{children}</SidebarInset>
  </SidebarProvider>;
}
