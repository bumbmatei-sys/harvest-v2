"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { EarlyTap } from "@/components/early-tap";
import { ArrowDownIcon } from "@/lib/phone-icons";
import { cn } from "@/lib/utils";
import { FreeAccountMenu } from "./free-account-menu";
import { PagesSheet, ProfileAvatar, SwitcherSheet, type PhonePage } from "./phone-header";
import { NotificationsBell } from "./notifications-bell";
import { PersonalNotificationsSheet } from "@/components/notifications/personal-notifications-sheet";
import { useMyMinistries } from "./use-my-ministries";
import { PhoneHeaderActions } from "./header-actions";


/**
 * The personal app's top bar (founder's navigation reference): Home shows the person's mark, "Personal" and a chevron; every other screen its title with a chevron; both open
 * the same switcher sheet as the ministry's (Personal, the person's ministries, Start a ministry). The bell opens the notifications screen; the avatar the account menu
 * (the personal account's real rows). Signed out there is no account to switch: the title stays plain and the avatar is the sign-in link.
 */
export function PersonalHeaderRow({ home, title, pages = [], name, signedIn, returnTo, notes }: { /** The Notes screen is open here (the account menu's row). */ notes?: boolean; home: boolean; title: string; /** The open app's pages: with several, the title opens them as a sheet, as in the ministry. */ pages?: readonly PhonePage[]; name?: string; signedIn: boolean; returnTo: string }) {
  const t = useTranslations("ComponentsAppShell"), free = useTranslations("FreeApp"), pathname = usePathname();
  // The bell's dot: unread notices across the joined communities, asked after hydration and again on each page change; a failed read shows no dot.
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    void fetch("/api/account/notifications/unread", { cache: "no-store", signal: controller.signal }).then((response) => (response.ok ? response.json() : null))
      .then((body: { unread: number } | null) => setUnread(body?.unread ?? 0)).catch(() => undefined);
    return () => controller.abort();
  }, [signedIn, pathname]);
  const [sheet, setSheet] = useState<"switcher" | "pages" | null>(null), [notices, setNotices] = useState(false);
  const open = sheet === "switcher", picker = !home && pages.length > 1;
  const { ministries, failed, retry } = useMyMinistries(open && signedIn);
  const label = home ? t("phoneSwitcherPersonal") : title;
  const body = <>
    {home && <ProfileAvatar name={name ?? ""} size="header" />}
    <span data-phone-destination="" className={cn("min-w-0 truncate tracking-[-0.65px]", home ? "text-[17px] font-semibold" : "text-[21px] font-[650]")}>{label}</span>
    {(signedIn || picker) && <><ArrowDownIcon aria-hidden="true" className="size-4 shrink-0 text-[var(--hv-tab)]" /><span className="sr-only">{picker ? t("phonePages") : t("phoneSwitchAccountHint")}</span></>}
  </>;
  return <div data-phone-header-row="" className="flex w-full items-center gap-2.5 lg:hidden">
    {signedIn || picker
      ? <EarlyTap><button type="button" data-phone-identity="" onClick={() => setSheet(picker ? "pages" : "switcher")} aria-haspopup="dialog" className="relative flex min-h-11 min-w-0 max-w-[78%] items-center gap-2 rounded-[12px] text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{body}</button></EarlyTap>
      : <div className="flex min-h-11 min-w-0 items-center gap-2">{body}</div>}
    <PhoneHeaderActions className="ms-auto">
      {signedIn && <button type="button" aria-haspopup="dialog" aria-label={unread > 0 ? t("phoneNotificationsUnread", { count: unread }) : free("notifications")} data-phone-notifications="" onClick={() => setNotices(true)} className="relative grid size-11 place-items-center rounded-full text-[var(--hv-tab-active)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><NotificationsBell unread={unread > 0} /></button>}
      <div data-phone-account="" className="flex"><FreeAccountMenu signedIn={signedIn} name={name} returnTo={returnTo} notes={notes} /></div>
    </PhoneHeaderActions>
    {signedIn && <SwitcherSheet open={open} onClose={() => setSheet(null)} name={name ?? ""} ministries={ministries} failed={failed} onRetry={retry} selected={undefined} />}
    {signedIn && <PersonalNotificationsSheet open={notices} onOpenChange={setNotices} onUnread={setUnread} />}
    {picker && <PagesSheet open={sheet === "pages"} onClose={() => setSheet(null)} title={title} pages={pages} />}
  </div>;
}
