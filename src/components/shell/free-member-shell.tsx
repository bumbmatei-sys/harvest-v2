/** Harvest-owned composition of the installed shadcn Sidebar (floating, collapsible to icons), as the ministry shell uses it. Notes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { HarvestLogo } from "@/components/brand/harvest-logo";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { freeRail, type FreeRailId, type FreeRailItem } from "@/lib/navigation";

/** Which switched-off screens stay out of the sidebar (`personalAppGates`, read on the server). */
export type FreeRailGates = Readonly<Record<"connect" | "saved" | "churches" | "communities", boolean>>;

/** Serving is listed only for a person with a shift now or ahead; asked after hydration, and a failed read lists nothing. */
function useServes() {
  const [serves, setServes] = React.useState(false);
  React.useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/account/serving", { cache: "no-store", signal: controller.signal }).then((response) => (response.ok ? response.json() : []))
      .then((shifts: { status: string }[]) => setServes(shifts.some((shift) => shift.status !== "recent"))).catch(() => undefined);
    return () => controller.abort();
  }, []);
  return serves;
}

/**
 * The signed-in member shell on desktop: a floating sidebar with names (collapsible to icons) that reaches everything the phone's dock and app grid do
 * (`freeRail` in the navigation registry). Below 1024px it is hidden and the page keeps the phone's header and dock, so this adds nothing on a phone.
 */
export function FreeMemberShell({ tab, gates, children }: { tab: FreeRailId; gates: FreeRailGates; children: React.ReactNode }) {
  const t = useTranslations("FreeShell"), nav = useTranslations("ComponentsAppShell");
  const pathname = usePathname(), serves = useServes();
  const shown = freeRail.filter((item) => !item.gate || (item.gate === "serving" ? serves : gates[item.gate]));
  // The page's own address decides what is open; a page outside the list (a course, a creator) marks the tab it was opened under.
  const under = shown.find((item) => item.href && (pathname === item.href || pathname.startsWith(`${item.href}/`)));
  const active = under?.id ?? tab;
  const entry = (item: FreeRailItem) => {
    const label = nav(item.label as never) as string, inner = <><item.icon aria-hidden="true" /><span className="group-data-[collapsible=icon]:sr-only">{label}</span></>;
    return <SidebarMenuItem key={item.id}>{item.href
      ? <SidebarMenuButton asChild isActive={item.id === active} tooltip={label}><Link href={item.href} prefetch={false} aria-current={item.id === active ? "page" : undefined} data-rail={item.id}>{inner}</Link></SidebarMenuButton>
      : <SidebarMenuButton asChild tooltip={t("soon", { name: label })}><span aria-disabled="true">{inner}<span className="sr-only">{t("comingSoon")}</span></span></SidebarMenuButton>}</SidebarMenuItem>;
  };
  const group = (items: FreeRailItem[], heading?: string) => <SidebarGroup>
      {heading && <SidebarGroupLabel>{heading}</SidebarGroupLabel>}
      <SidebarGroupContent><SidebarMenu className="gap-0.5">{items.map(entry)}</SidebarMenu></SidebarGroupContent>
  </SidebarGroup>;
  return <SidebarProvider persist className="min-h-dvh max-lg:[&_[data-slot=sidebar]]:hidden">
    <Sidebar variant="floating" collapsible="icon" className="max-lg:hidden">
      <SidebarHeader>
        <SidebarMenu><SidebarMenuItem><SidebarMenuButton size="lg" asChild tooltip={t("home")}><Link href="/account/welcome" prefetch={false} aria-label={t("home")}>
          <HarvestLogo className="size-6 shrink-0" /><span className="text-base font-semibold group-data-[collapsible=icon]:sr-only">{t("navigation")}</span>
        </Link></SidebarMenuButton></SidebarMenuItem></SidebarMenu>
      </SidebarHeader>
      <SidebarContent className="gap-0">
        <nav aria-label={t("navigation")}>
          {group(shown.filter((item) => item.group === "main"))}
          {group(shown.filter((item) => item.group === "apps" && !item.end), t("apps"))}
        </nav>
      </SidebarContent>
      <SidebarFooter>
        <nav aria-label={t("account")}><SidebarMenu>{shown.filter((item) => item.end).map(entry)}</SidebarMenu></nav>
        <SidebarTrigger size="icon-responsive" className="self-end group-data-[collapsible=icon]:self-center" />
      </SidebarFooter>
    </Sidebar>
    <SidebarInset className="min-w-0 overflow-hidden">{children}</SidebarInset>
  </SidebarProvider>;
}
