"use client";
import { personalHomePath } from "@/lib/ministry-landing";
import { usePendingPage } from "@/lib/pending-page";
import { Skeleton } from "@/components/ui/skeleton";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { EarlyTap } from "@/components/early-tap";
import { ArrowDownIcon } from "@/lib/phone-icons";
import { cn } from "@/lib/utils";
import { phoneTitleMenu } from "@/lib/phone-title";
import { FreeAccountMenu } from "./free-account-menu";
import { PagesSheet, type PhonePage } from "./phone-header";
import { NotificationsBell } from "./notifications-bell";
import { PersonalNotificationsSheet } from "@/components/notifications/personal-notifications-sheet";


/**
 * The personal app's top bar (aligned with the ministry Home): Home shows a plain "Personal" title in the middle; every other screen its title with a chevron only
 * for two or more pages (`phoneTitleMenu`). The profile picture on the left opens the one "Your account" sheet (the person, their ministries and the account's rows). The bell on the right opens the notifications screen. Signed out there is no account to switch: the title stays plain and the avatar is the sign-in link.
 */
export function PersonalHeaderRow({ home: here, title: own, pages = [], name, signedIn, returnTo, notes, apps = [] }: { /** The menu's apps, to name the page being waited for. */ apps?: readonly { href: string | null; label: string }[]; /** The Notes screen is open here (the account menu's row). */ notes?: boolean; home: boolean; title: string; /** The open app's pages: with several, the title opens them as a sheet, as in the ministry. */ pages?: readonly PhonePage[]; name?: string; signedIn: boolean; returnTo: string }) {
  const t = useTranslations("ComponentsAppShell"), free = useTranslations("FreeApp"), pathname = usePathname();
  // While a page is on its way the title already names it, from the same menu; a page the menu does not name shows a neutral bar.
  const pending = usePendingPage();
  const awaited = pending ? apps.find((app) => app.href && (pending === app.href || app.href !== personalHomePath && pending.startsWith(`${app.href}/`))) : undefined;
  const home = pending ? pending === personalHomePath : here;
  const title = pending ? awaited ? t(`phoneApps.${awaited.label}` as never) : "" : own;
  // The bell's dot: unread notices across the joined communities, asked after hydration and again on each page change; a failed read shows no dot.
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    void fetch("/api/account/notifications/unread", { cache: "no-store", signal: controller.signal }).then((response) => (response.ok ? response.json() : null))
      .then((body: { unread: number } | null) => setUnread(body?.unread ?? 0)).catch(() => undefined);
    return () => controller.abort();
  }, [signedIn, pathname]);
  const [sheet, setSheet] = useState<"account" | "pages" | null>(null), [notices, setNotices] = useState(false);
  const open = sheet === "account", picker = !pending && !home && pages.length > 1;
  const menu = phoneTitleMenu({ home, homeOpens: null, pages: pending ? 0 : pages.length });
  const account = <FreeAccountMenu signedIn={signedIn} name={name} returnTo={returnTo} notes={notes} home={home} button open={open} onOpenChange={(next) => setSheet(next ? "account" : null)} />;
  const label = home ? t("phoneSwitcherPersonal") : title;
  const body = <>
    {pending && !label ? <Skeleton data-phone-destination="" className="h-4 w-28 bg-foreground/10" /> : <span data-phone-destination="" className="min-w-0 truncate text-[17px] font-semibold tracking-[-0.65px]">{label}</span>}
    {menu === "pages" && <><ArrowDownIcon aria-hidden="true" className="size-4 shrink-0 text-[var(--hv-tab)]" /><span className="sr-only">{t("phonePages")}</span></>}
  </>;
  const identity = "relative col-start-2 row-start-1 flex min-h-11 min-w-0 max-w-full items-center justify-center gap-2 justify-self-center";
  return <div data-phone-header-row="" data-top-row="" className="grid w-full items-center gap-x-2 lg:hidden">
    <div data-phone-account="" className="col-start-1 row-start-1 flex justify-self-start">{account}</div>
    {menu
      ? <EarlyTap><button type="button" data-phone-identity="" onClick={() => setSheet("pages")} aria-haspopup="dialog" className={cn(identity, "rounded-[12px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")}>{body}</button></EarlyTap>
      : <div data-phone-identity="" className={identity}>{body}</div>}
    <div data-top-actions="" className="col-start-3 row-start-1 flex items-center justify-self-end">
      {signedIn && <button type="button" aria-haspopup="dialog" aria-label={unread > 0 ? t("phoneNotificationsUnread", { count: unread }) : free("notifications")} data-phone-notifications="" onClick={() => setNotices(true)} className="relative grid size-11 place-items-center rounded-full text-[var(--hv-tab-active)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><NotificationsBell unread={unread > 0} /></button>}
    </div>
    {signedIn && <PersonalNotificationsSheet open={notices} onOpenChange={setNotices} onUnread={setUnread} />}
    {picker && <PagesSheet open={sheet === "pages"} onClose={() => setSheet(null)} title={title} pages={pages} />}
  </div>;
}
