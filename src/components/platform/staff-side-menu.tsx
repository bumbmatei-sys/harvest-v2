"use client";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { HarvestLogo } from "@/components/brand/harvest-logo";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";

export type StaffMenuItem = { id: string; href: string; label: string };

/** The Harvest staff side menu (the approved Help drawing, "dstaff"): one list of the staff pages. A page adds itself by being one more entry. */
export function StaffSideMenu({ name, items, active }: { name: string; items: StaffMenuItem[]; active: string }) {
  const t = useTranslations("StaffHelp.menu");
  return <Sidebar variant="inset">
    <SidebarHeader className="flex-row items-center gap-3 px-3 py-4"><HarvestLogo className="size-8 text-foreground" /><span className="text-[15px] font-semibold">{name}</span></SidebarHeader>
    <SidebarContent><SidebarGroup><SidebarGroupContent><nav aria-label={t("label")}><SidebarMenu className="lg:gap-px">
      {items.map((item) => <SidebarMenuItem key={item.id}><SidebarMenuButton asChild isActive={item.id === active} className="h-11 px-3 text-[15px] font-medium lg:h-9">
        <Link href={item.href} prefetch={false} aria-current={item.id === active ? "page" : undefined}>{item.label}</Link></SidebarMenuButton></SidebarMenuItem>)}
    </SidebarMenu></nav></SidebarGroupContent></SidebarGroup></SidebarContent>
    <SidebarFooter className="px-2 pb-4"><SidebarMenu><SidebarMenuItem><SidebarMenuButton asChild className="h-11 px-3 text-[15px] font-medium lg:h-9">
      <Link href="/" prefetch={false} data-back-to-app=""><ArrowLeft aria-hidden="true" />{t("app")}</Link></SidebarMenuButton></SidebarMenuItem></SidebarMenu></SidebarFooter>
  </Sidebar>;
}
