"use client";
import { usePathname, useRouter } from "next/navigation";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { useTranslations } from "next-intl";
import { StaffShellContext } from "@/components/platform/staff-shell-context";
import { StaffSideMenu, type StaffMenuItem } from "@/components/platform/staff-side-menu";
import { AppFrame } from "@/components/shell/app-frame";
import { SidebarInset } from "@/components/ui/sidebar";

/** The phone's header as drawn: a round back button, the page's name in the middle. The sidebar is the computer's way around; on a phone Home is. */
function PhoneHead({ name, items, path }: { name: string; items: StaffMenuItem[]; path: string }) {
  const t = useTranslations("StaffScreens"), router = useRouter();
  const home = path === "/platform/home", ministry = /^\/platform\/ministries\/./.test(path);
  const title = home ? name : ministry ? t("ministry") : items.filter((item) => path === item.href || path.startsWith(`${item.href}/`)).sort((a, b) => b.href.length - a.href.length)[0]?.label ?? name;
  return <div className="phone-header-curve phone-header-pin -mx-4 lg:hidden" data-staff-phone-header="">
    <PhoneDetailHeader title={title} strong backLabel={t("back")} onBack={() => router.push(home ? "/" : ministry ? "/platform/ministries" : "/platform/home")} />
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
      <main id="main-content" tabIndex={0} className="min-w-0 space-y-4 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset lg:flex lg:h-[calc(100dvh-1.125rem)] lg:flex-col lg:space-y-3.5 lg:overflow-y-auto lg:px-7 lg:pt-4">
        {/* The phone's header. A computer needs no line here: the side menu names the place (founder, 26 December 2026). */}
        <PhoneHead name={name} items={items} path={path} />
        <StaffShellContext.Provider value={true}>{children}</StaffShellContext.Provider>
      </main>
    </SidebarInset>
  </AppFrame>;
}
/** The page's title, with its one action beside it. On a phone the header names the page, and the action stands in it. */
export function StaffTitle({ title, action }: { title: string; action?: React.ReactNode }) {
  // `contents` on a phone: an sr-only wrapper would clip the action too.
  return <div className="flex items-center gap-3 max-lg:contents lg:min-h-11">
    <h1 className="min-w-0 flex-1 text-[27px] font-bold tracking-tight max-lg:sr-only">{title}</h1>
    {action && <div className="max-lg:fixed max-lg:right-3 max-lg:top-[calc(env(safe-area-inset-top)+0.5rem)] max-lg:z-30">{action}</div>}
  </div>;
}
