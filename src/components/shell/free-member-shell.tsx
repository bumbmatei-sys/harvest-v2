/** Derived from Shadcn UI Kit item dashboard-shell4 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens), through the shared icon rail (icon-rail.tsx). Local changes: docs/ui-sources.md. */
"use client";

import { useFailure } from "@/hooks/use-failure";
import * as React from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { AppFrame } from "@/components/shell/app-frame";
import { cn } from "@/lib/utils";
import { IconRailSidebar, RailFace, railEntry, railEntryRoomy, type RailItem } from "@/components/shell/icon-rail";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { ProfileIcon, SignOutIcon } from "@/lib/phone-icons";
import { signOut } from "@/lib/sign-out";
import { freeRail, type FreeRailId, type FreeRailItem } from "@/lib/navigation";

/** Which switched-off screens stay out of the rail (`personalAppGates`, read on the server). */
export type FreeRailGates = Readonly<Record<"connect" | "saved" | "churches" | "communities" | "tools", boolean>>;

/** Sign out, under the profile at the foot of the rail. */
function RailSignOut() {
  const t = useTranslations("Invitations"), [busy, setBusy] = React.useState(false), failure = useFailure();
  async function leave() {
    setBusy(true);
    try {
      const result = await signOut();
      if (result === null) return;
      if (result.error) { failure("signOut", () => void leave()); return; }
      window.location.replace("/resources/start");
    } catch { failure("signOut", () => void leave()); } finally { setBusy(false); }
  }
  return <SidebarMenu className="items-stretch px-0"><SidebarMenuItem>
    <SidebarMenuButton disabled={busy} onClick={() => void leave()} data-rail-sign-out="" className={cn(railEntry, railEntryRoomy)}><RailFace icon={<SignOutIcon aria-hidden="true" />} name={t("signOut")} /></SidebarMenuButton>
  </SidebarMenuItem></SidebarMenu>;
}

/**
 * The signed-in member shell on desktop: the community shell's icon rail with everything the phone's dock and app grid reach (`freeRail` in the
 * navigation registry); each name is its tooltip. An item with no built page is shown disabled, as coming soon. Below 1024px the rail is hidden and the
 * page keeps the phone's header and dock, so this adds nothing on a phone.
 */
export function FreeMemberShell({ tab, gates, serves: answer, children }: { tab: FreeRailId; gates: FreeRailGates; /** Has a shift now or ahead, read on the server and streamed in. */ serves: Promise<boolean>; children: React.ReactNode }) {
  const t = useTranslations("FreeShell"), nav = useTranslations("ComponentsAppShell");
  const pathname = usePathname();
  const [serves, setServes] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    // A promise sent from the server is only thenable: it has no `catch`.
    answer.then((value) => { if (live) setServes(value); }, () => undefined);
    return () => { live = false; };
  }, [answer]);
  // Connect stays while either of its views is open: chats, or the person's communities.
  const shown = freeRail.filter((def: FreeRailItem) => !def.gate || (def.gate === "serving" ? serves || pathname === def.href || pathname.startsWith(`${def.href}/`) : def.id === "connect" ? gates.connect || gates.communities : gates[def.gate]));
  // The page's own address decides what is open; a page outside the list (a course, a creator) marks the tab it was opened under.
  const under = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  const active = shown.find((def) => (def.href && under(def.href)) || def.also?.some(under))?.id ?? (tab === "events" ? "calendar" : tab);
  // Each entry is drawn with the phone's icon for the same thing (the app grid's one map); the profile has its own.
  const rail = (end: boolean) => shown.filter((def) => Boolean(def.end) === end).map((def): RailItem => {
    const icon = def.id === "profile" ? ProfileIcon : phoneAppPresentation(def.id).icon;
    const href = def.id === "calendar" && !gates.tools ? "/account/events" : def.id === "connect" && !gates.connect ? "/account/communities" : def.href;
    return href ? { id: def.id, icon, href } : { id: def.id, icon, soon: true as const };
  });
  const free = useTranslations("FreeApp");
  // One short name each; "Your profile" is just Profile under its icon.
  const label = (item: RailItem) => item.id === "profile" ? free("profile") : nav(freeRail.find((def) => def.id === item.id)!.label as never) as string;
  return <AppFrame scroll="page" open persist={false} className="min-h-dvh max-lg:[&_[data-slot=sidebar]]:hidden" style={{ "--sidebar-width": "calc(var(--spacing) * 24)" } as React.CSSProperties}>
    <IconRailSidebar variant="inset" items={rail(false)} endItems={rail(true)} isActive={(item) => item.id === active} label={label} home={{ href: "/account/welcome", label: t("home") }}
      roomy footer={<RailSignOut />} labels={{ navigation: t("navigation"), endNavigation: t("account"), comingSoon: t("comingSoon"), soon: (name) => t("soon", { name }), many: "99+", badge: () => "" }} />
    <SidebarInset className="min-w-0 max-lg:overflow-x-clip lg:overflow-hidden">{children}</SidebarInset>
  </AppFrame>;
}
