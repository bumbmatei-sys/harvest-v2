"use client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronsUpDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { MinistrySearchDialog, MinistrySwitcher } from "@/components/ministry-switcher";
import { MinistryMark } from "@/components/phone-nav/phone-header";
import { RailFace, railEntry } from "@/components/shell/icon-rail";
import type { SwitcherMinistry } from "@/lib/ministry-switcher";

/** The top of the ministry sidebar: the ministry's mark and name, opening the ministry switcher (founder, 22 Dec 2026). */
export function MinistryHeader({ ministries, selected, name, logoUrl }: { ministries: readonly SwitcherMinistry[]; selected: string; name: string; logoUrl?: string | null }) {
  const t = useTranslations("ComponentsAppShell");
  const { state, isMobile, setOpenMobile } = useSidebar();
  const [open, setOpen] = useState(false), [searchOpen, setSearchOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null), pending = useRef(false);
  const collapsed = state === "collapsed" && !isMobile;
  return <SidebarHeader className="gap-0 px-[13px] pt-2 pb-1 group-data-[collapsible=icon]:px-0">
    <SidebarMenu><SidebarMenuItem>
      <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>{collapsed
          ? <SidebarMenuButton ref={trigger} className={railEntry} aria-label={t("switchMinistry")} data-ministry-header=""><RailFace icon={<MinistryMark logoUrl={logoUrl} />} name={name} /></SidebarMenuButton>
          : <SidebarMenuButton ref={trigger} size="lg" className="h-11 gap-2 rounded-[10px]" data-ministry-header="">
            <MinistryMark logoUrl={logoUrl} />
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-sidebar-accent-foreground">{name}</span>
            <ChevronsUpDown aria-hidden="true" className="text-muted-foreground" /><span className="sr-only">{t("switchMinistry")}</span>
          </SidebarMenuButton>}</DropdownMenuTrigger>
        <DropdownMenuContent align="start" side={collapsed ? "right" : "bottom"} className="w-64"
          onCloseAutoFocus={(event) => { if (pending.current) event.preventDefault(); }}>
          <MinistrySwitcher ministries={ministries} selected={selected} onNavigate={() => setOpenMobile(false)} onOpenSearch={() => { pending.current = true; setSearchOpen(true); }} />
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem></SidebarMenu>
    <MinistrySearchDialog ministries={ministries} selected={selected} open={searchOpen} onOpenChange={setSearchOpen} onNavigate={() => setOpenMobile(false)}
      onCloseAutoFocus={(event) => { event.preventDefault(); pending.current = false; trigger.current?.focus(); }} />
  </SidebarHeader>;
}
