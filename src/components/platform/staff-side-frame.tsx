"use client";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { StaffShellContext } from "@/components/platform/staff-shell-context";
import { StaffSideMenu, type StaffMenuItem } from "@/components/platform/staff-side-menu";
import { AppFrame } from "@/components/shell/app-frame";
import { Button } from "@/components/ui/button";
import { SidebarInset, useSidebar } from "@/components/ui/sidebar";
import { Menu } from "lucide-react";

function OpenMenu() {
  const { toggleSidebar } = useSidebar(), t = useTranslations("StaffHelp.menu");
  return <Button type="button" variant="secondary" size="icon" className="size-11 rounded-full shadow-soft lg:hidden" aria-label={t("open")} onClick={toggleSidebar}><Menu aria-hidden="true" /></Button>;
}

/** The staff pages beside the staff side menu: the desktop frame both apps use, and a menu button on a phone. The page under the address is the chosen entry. */
export function StaffSideFrame({ name, skip, items, children }: { name: string; skip: string; items: StaffMenuItem[]; children: React.ReactNode }) {
  const path = usePathname();
  const active = items.filter((item) => path === item.href || path.startsWith(`${item.href}/`)).sort((a, b) => b.href.length - a.href.length)[0]?.id ?? "";
  return <AppFrame scroll="page" open persist={false} className="min-h-dvh" style={{ "--sidebar-width": "17rem" } as React.CSSProperties}>
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:p-3">{skip}</a>
    <StaffSideMenu name={name} items={items} active={active} />
    <SidebarInset className="min-w-0">
      <main id="main-content" tabIndex={-1} className="min-w-0 space-y-4 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none lg:flex lg:h-[calc(100dvh-1.125rem)] lg:flex-col lg:space-y-3.5 lg:overflow-y-auto lg:px-7 lg:pt-4">
        {/* The phone's header. A computer needs no line here: the side menu names the place (founder, 26 December 2026). */}
        <div className="flex min-h-11 items-center gap-3 lg:hidden"><OpenMenu /><p className="text-[15px] text-muted-foreground">{name}</p></div>
        <StaffShellContext.Provider value={true}>{children}</StaffShellContext.Provider>
      </main>
    </SidebarInset>
  </AppFrame>;
}
/** The page's title, with its one action beside it. */
export function StaffTitle({ title, action }: { title: string; action?: React.ReactNode }) {
  return <div className="flex min-h-11 items-center gap-3 pt-2 lg:pt-0"><h1 className="min-w-0 flex-1 text-[27px] font-bold tracking-tight">{title}</h1>{action}</div>;
}
