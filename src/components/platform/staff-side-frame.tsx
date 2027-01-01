"use client";
import { usePathname, useRouter } from "next/navigation";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { useTranslations } from "next-intl";
import { staffAdd, staffBack, StaffShellContext } from "@/components/platform/staff-shell-context";
import { navigationBlocked } from "@/hooks/use-unsaved-changes-guard";
import { StaffSideMenu, type StaffMenuItem } from "@/components/platform/staff-side-menu";
import { AppFrame } from "@/components/shell/app-frame";
import { SidebarInset, useSidebar } from "@/components/ui/sidebar";
import { Menu, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/** The phone's header as drawn: the app's curved band, a round back button and the page's name in the middle; the menu button stands at its end. */
function PhoneHead({ name, items, path }: { name: string; items: StaffMenuItem[]; path: string }) {
  const { toggleSidebar } = useSidebar(), router = useRouter(), t = useTranslations("StaffHelp.menu"), screens = useTranslations("StaffScreens");
  const home = path === "/platform/home", ministry = /^\/platform\/ministries\/./.test(path);
  const title = home ? name : ministry ? screens("ministry") : items.filter((item) => path === item.href || path.startsWith(`${item.href}/`)).sort((a, b) => b.href.length - a.href.length)[0]?.label ?? name;
  const back = () => {
    if (!window.dispatchEvent(new CustomEvent(staffBack, { cancelable: true }))) return;
    const href = home ? "/" : ministry ? "/platform/ministries" : "/platform/home";
    if (!navigationBlocked(href)) router.push(href);
  };
  return <div className="phone-header-curve phone-header-pin -mx-4 lg:hidden" data-staff-phone-header="">
    <PhoneDetailHeader title={title} strong backLabel={t("back")} onBack={back}
      action={path === "/platform/team"
        // As drawn: the team page's one action stands in the header. The menu is reached from Home.
        ? <PhoneRoundButton label={screens("team.add")} onClick={() => window.dispatchEvent(new CustomEvent(staffAdd))}><Plus aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
        : <PhoneRoundButton label={t("open")} onClick={toggleSidebar}><Menu aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>} />
  </div>;
}

/** The staff pages beside the staff side menu: the desktop frame both apps use, and a menu button on a phone. The page under the address is the chosen entry. */
export function StaffSideFrame({ name, skip, items, children }: { name: string; skip: string; items: StaffMenuItem[]; children: React.ReactNode }) {
  const path = usePathname();
  const active = items.filter((item) => path === item.href || path.startsWith(`${item.href}/`)).sort((a, b) => b.href.length - a.href.length)[0]?.id ?? "";
  return <AppFrame scroll="page" open persist={false} className="min-h-dvh" style={{ "--sidebar-width": "17rem" } as React.CSSProperties}>
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:p-3">{skip}</a>
    <StaffSideMenu name={name} items={items} active={active} />
    <SidebarInset className="min-w-0">
      {/* The computer's scroll area, so the keyboard must reach it. */}
      <main id="main-content" tabIndex={0} className="relative min-w-0 space-y-4 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset lg:flex lg:h-[calc(100dvh-1.125rem)] lg:flex-col lg:space-y-3.5 lg:overflow-y-auto lg:px-7 lg:pt-4">
        {/* The phone's header. A computer needs no line here: the side menu names the place (founder, 26 December 2026). */}
        <PhoneHead name={name} items={items} path={path} />
        <StaffShellContext.Provider value={true}>{children}</StaffShellContext.Provider>
      </main>
    </SidebarInset>
  </AppFrame>;
}
/** The page's title, with its one action beside it. On a phone the header names the page, so only the action shows here. */
export function StaffTitle({ title, action, actionInHeader = false }: { title: string; action?: React.ReactNode; /** A phone shows this action in its header instead. */ actionInHeader?: boolean }) {
  return <div className={cn("flex items-center justify-end gap-3 lg:min-h-11", action && !actionInHeader ? "min-h-11" : "max-lg:contents")}>
    <h1 className="min-w-0 flex-1 text-[27px] font-bold tracking-tight max-lg:sr-only">{title}</h1>{action}
  </div>;
}
