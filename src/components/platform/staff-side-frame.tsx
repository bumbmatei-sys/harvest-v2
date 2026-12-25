"use client";
import { useTranslations } from "next-intl";
import { StaffSideMenu, type StaffMenuItem } from "@/components/platform/staff-side-menu";
import { AppFrame } from "@/components/shell/app-frame";
import { Button } from "@/components/ui/button";
import { SidebarInset, useSidebar } from "@/components/ui/sidebar";
import { Menu } from "lucide-react";

function OpenMenu() {
  const { toggleSidebar } = useSidebar(), t = useTranslations("StaffHelp.menu");
  return <Button type="button" variant="secondary" size="icon" className="size-11 rounded-full shadow-soft lg:hidden" aria-label={t("open")} onClick={toggleSidebar}><Menu aria-hidden="true" /></Button>;
}

/** A staff page beside the staff side menu: the desktop frame both apps use, and a menu button on a phone. */
export function StaffSideFrame({ name, skip, items, active, children }: { name: string; skip: string; items: StaffMenuItem[]; active: string; children: React.ReactNode }) {
  return <AppFrame scroll="page" open persist={false} className="min-h-dvh">
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:p-3">{skip}</a>
    <StaffSideMenu name={name} items={items} active={active} />
    <SidebarInset className="min-w-0">
      <main id="main-content" tabIndex={-1} className="min-w-0 space-y-4 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none lg:flex lg:h-[calc(100dvh-1.125rem)] lg:flex-col lg:overflow-y-auto lg:px-7">
        <div className="flex min-h-11 items-center gap-3"><OpenMenu /><p className="text-sm text-muted-foreground">{name}</p></div>
        {children}
      </main>
    </SidebarInset>
  </AppFrame>;
}
/** The page's title, with its one action beside it. */
export function StaffTitle({ title, action }: { title: string; action?: React.ReactNode }) {
  return <div className="flex min-h-11 items-center gap-3 pt-2"><h1 className="min-w-0 flex-1 text-[27px] font-semibold tracking-tight">{title}</h1>{action}</div>;
}
