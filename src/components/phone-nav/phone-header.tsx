"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Bell, Check, SlidersHorizontal, ChevronDown, ChevronRight, CircleHelp, LogOut, Plus, Settings, Star, UserRound } from "lucide-react";
import { HarvestLogo } from "@/components/brand/harvest-logo";
import { useSettings } from "@/components/settings/settings-context";
import { ownsMinistry, personalHomePath } from "@/lib/ministry-landing";
import { ministryHref, switcherRoleKey, type SwitcherMinistry } from "@/lib/ministry-switcher";
import { cn } from "@/lib/utils";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "./phone-sheet";
import { PhoneNotifications, requestNotifications } from "./notifications-button";
import { customizeHomeHref, requestCustomizeHome } from "@/components/home/customize-home-event";
import { usePathname, useRouter } from "next/navigation";
import { PillRow, type PillRowItem } from "./page-pills";
import { PhoneSearch } from "./search";
import type { PhoneTab } from "@/lib/navigation";
import type { PhoneApp } from "@/lib/phone-apps";

const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase() || "?";
const logoTile = "grid size-[30px] shrink-0 place-items-center overflow-hidden rounded-[9px] border border-[var(--hv-logo-line)] bg-[image:var(--hv-logo-grad)] text-[var(--hv-logo-fg)]";
/** The ministry's mark: its logo when it has one, else the pixel wheat (never initials). */
function MinistryMark({ logoUrl }: { logoUrl?: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <span aria-hidden="true" className={logoTile}>{logoUrl ? <img src={logoUrl} alt="" className="size-full object-cover" /> : <HarvestLogo className="size-5" />}</span>;
}
/** The profile avatar: the reference's warm gradient, with its online dot where asked (the header button). */
function ProfileAvatar({ name, size, online = false }: { name: string; size: "header" | "large"; online?: boolean }) {
  return <span aria-hidden="true" className={cn("relative grid shrink-0 place-items-center rounded-full bg-[image:var(--hv-avatar-grad)] font-semibold text-[var(--hv-avatar-fg)]", size === "large" ? "size-12 text-base" : "size-[34px] text-[13px]")}>
    {initialsOf(name)}{online && <span data-online="" className="absolute right-0 bottom-0 size-2.5 rounded-full border-2 border-[var(--hv-header)] bg-[var(--hv-online)]" />}
  </span>;
}

/**
 * The phone top bar of the founder's navigation reference (19 Dec 2026), first row: Home shows the ministry mark, its name and a chevron; every other screen shows its
 * title with a chevron; both open the account switcher sheet. The bell with its dot and the profile avatar (the account sheet) sit at the right. The search and the page
 * picker are the second row (`PhoneSearchRow`, `PhonePagePicker`). Everything is the shared PhoneSheet, so every phone menu stays one pattern.
 */
export type PhonePage = Pick<PillRowItem, "id" | "icon" | "active" | "label"> & { href: string };

export function PhoneHeaderRow({ home, title, pages = [], ministryName, ministries, selected, tenantId, name, email, busy, onSignOut }: {
  home: boolean; /** The open app's pages: with several, the title opens them as a sheet (the reference's "People ▾"), and no page strip is drawn. */ pages?: readonly PhonePage[]; title: string; ministryName: string; ministries: readonly SwitcherMinistry[]; selected?: string; tenantId: string; name: string; email: string; busy: boolean; onSignOut: () => void;
}) {
  const t = useTranslations("ComponentsAppShell");
  const [sheet, setSheet] = useState<"switcher" | "account" | "pages" | null>(null);
  const picker = !home && pages.length > 1;
  const close = () => setSheet(null);
  return <div data-phone-header-row="" className="flex w-full items-center gap-2.5 lg:hidden">
    <button type="button" data-phone-identity="" onClick={() => setSheet(picker ? "pages" : "switcher")} aria-haspopup="dialog"
      className="relative flex min-h-11 min-w-0 max-w-[78%] items-center gap-2 rounded-[12px] text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      {home && <MinistryMark logoUrl={ministries.find((item) => item.tenantId === selected)?.logoUrl} />}
      <span data-phone-destination="" className={cn("min-w-0 truncate tracking-[-0.65px]", home ? "text-[17px] font-semibold" : "text-[21px] font-[650]")}>{home ? ministryName : title}</span>
      <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-[var(--hv-tab)]" /><span className="sr-only">{picker ? t("phonePages") : t("phoneSwitchAccountHint")}</span>
    </button>
    <div className="ms-auto flex shrink-0 items-center gap-1.5">
      <PhoneNotifications tenantId={tenantId} />
      <button type="button" data-phone-account="" aria-label={t("accountMenu")} aria-haspopup="dialog" onClick={() => setSheet("account")}
        className="relative flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <ProfileAvatar name={name} size="header" online />
      </button>
    </div>
    {picker && <PhoneSheet open={sheet === "pages"} onOpenChange={(value) => { if (!value) close(); }}>
      <PhoneSheetContent title={title} closeLabel={t("phoneBack")} data-phone-page-sheet="">
        {pages.map((page) => { const Icon = page.icon; return <Link key={page.id} href={page.href} onClick={close} aria-current={page.active ? "page" : undefined} className={optionClass}>
          <Row icon={Icon ? <Icon aria-hidden="true" className="size-[21px] shrink-0 stroke-[1.75]" /> : null} title={page.label} end={page.active ? <Check aria-hidden="true" className="size-5 text-[var(--hv-blue)]" /> : undefined} /></Link>; })}
      </PhoneSheetContent>
    </PhoneSheet>}
    <SwitcherSheet open={sheet === "switcher"} onClose={close} name={name} ministries={ministries} selected={selected} />
    <AccountSheet open={sheet === "account"} onClose={close} onSwitch={() => setSheet("switcher")} name={name} email={email} ministries={ministries} selected={selected} tenantId={tenantId} busy={busy} onSignOut={onSignOut} />
  </div>;
}

function Row({ icon, title, detail, end, className }: { icon: ReactNode; title: string; detail?: string; end?: ReactNode; className?: string }) {
  return <>{icon}<span className={cn("min-w-0 flex-1 text-left", className)}><span className="block truncate">{title}</span>{detail && <span className="block truncate text-xs text-[var(--hv-count)]">{detail}</span>}</span>{end}</>;
}
const optionClass = cn(phoneSheetOption, "h-auto min-h-[56px] py-2");

/** "Switch account": the personal app, the ministries (the current one checked) and starting a ministry. */
export function SwitcherSheet({ open, onClose, name, ministries, selected }: { open: boolean; onClose: () => void; name: string; ministries: readonly SwitcherMinistry[]; selected?: string }) {
  const t = useTranslations("ComponentsAppShell"), menu = useTranslations("AccountMenu");
  const roleDetail = (item: SwitcherMinistry) => { const key = switcherRoleKey(item.role); const role = key ? t(`roles.${key}`) : item.role; return item.memberCount === undefined ? role : t("roleAndMembers", { role, members: t("memberCount", { count: item.memberCount }) }); };
  const inMinistry = ministries.some((item) => item.tenantId === selected);
  return <PhoneSheet open={open} onOpenChange={(value) => { if (!value) onClose(); }}>
    <PhoneSheetContent title={t("phoneSwitchAccountTitle")} closeLabel={t("phoneBack")} data-phone-switcher="">
      <p className="mt-4 mb-1 text-xs font-medium text-[var(--hv-count)]">{t("phoneSwitcherPersonal")}</p>
      <Link href={personalHomePath} onClick={onClose} aria-current={!inMinistry ? "true" : undefined} className={optionClass}>
        <Row icon={<ProfileAvatar name={name} size="header" />} title={name} detail={menu("personalApp")} end={!inMinistry ? <Check aria-hidden="true" className="size-5 text-[var(--hv-blue)]" /> : undefined} />
      </Link>
      <p className="mt-4 mb-1 text-xs font-medium text-[var(--hv-count)]">{t("phoneSwitcherMinistries")}</p>
      {ministries.map((item) => <Link key={item.tenantId} href={ministryHref(item.tenantId)} onClick={onClose} aria-current={item.tenantId === selected ? "true" : undefined} className={optionClass}>
        <Row icon={<MinistryMark logoUrl={item.logoUrl} />} title={item.name} detail={roleDetail(item)} end={item.tenantId === selected ? <Check aria-hidden="true" className="size-5 text-[var(--hv-blue)]" /> : undefined} />
      </Link>)}
      {ministries.length === 0 && <p role="status" className="py-3 text-sm text-[var(--hv-count)]">{t("noMinistries")}</p>}
      {/* One owned ministry per account (17 Dec 2026): an owner is not offered another one. */}
      {!ownsMinistry(ministries) && <Link href="/workspaces/new" onClick={onClose} className={optionClass}><Row icon={<span aria-hidden="true" className={logoTile}><Plus className="size-4" /></span>} title={t("phoneStartMinistry")} detail={t("phoneStartMinistryDetail")} /></Link>}
      <p className="my-4 text-center text-xs text-[var(--hv-count)]">{t("phoneSwitcherFooter")}</p>
    </PhoneSheetContent>
  </PhoneSheet>;
}

/** The account sheet: who is signed in and the account's own places, each an existing screen. */
function AccountSheet({ open, onClose, onSwitch, name, email, ministries, selected, tenantId, busy, onSignOut }: {
  open: boolean; onClose: () => void; onSwitch: () => void; name: string; email: string; ministries: readonly SwitcherMinistry[]; selected?: string; tenantId: string; busy: boolean; onSignOut: () => void;
}) {
  const t = useTranslations("ComponentsAppShell"), menu = useTranslations("AccountMenu");
  const settings = useSettings(), openCustomize = useCustomizeHome();
  const current = ministries.find((item) => item.tenantId === selected);
  const key = current ? switcherRoleKey(current.role) : null;
  const detail = current ? `${current.name} · ${key ? t(`roles.${key}`) : current.role}` : menu("personalApp");
  const icon = (Icon: typeof Settings) => <Icon aria-hidden="true" className="size-[21px] shrink-0 stroke-[1.75]" />;
  const chevron = <ChevronRight aria-hidden="true" className="size-4 text-[var(--hv-count)]" />;
  return <PhoneSheet open={open} onOpenChange={(value) => { if (!value) onClose(); }}>
    <PhoneSheetContent title={t("phoneYourAccount")} closeLabel={t("phoneBack")} data-phone-account-sheet="">
      <div data-account-identity="" className="mb-2 flex items-center gap-3 rounded-[15px] border border-[var(--hv-line)] bg-card p-[15px]">
        <ProfileAvatar name={name} size="large" />
        <span className="min-w-0"><b className="block truncate text-[17px] tracking-tight">{name}</b><span className="block truncate text-xs text-[var(--hv-count)]" title={email}>{detail}</span></span>
      </div>
      <button type="button" className={optionClass} onClick={onSwitch}><Row icon={icon(UserRound)} title={t("switchMinistry")} detail={t("phoneSwitchDetail")} end={chevron} /></button>
      <button type="button" className={optionClass} onClick={() => { onClose(); settings?.open(undefined, null); }}><Row icon={icon(Settings)} title={t("settings")} detail={t("phoneSettingsDetail")} end={chevron} /></button>
      <button type="button" className={optionClass} onClick={() => { onClose(); openCustomize(`/workspaces/${tenantId}/home`); }}><Row icon={icon(Star)} title={t("phoneCustomizeHome")} detail={t("phoneCustomizeHomeDetail")} end={chevron} /></button>
      <button type="button" className={optionClass} onClick={() => { onClose(); requestNotifications(); }}><Row icon={icon(Bell)} title={t("phoneNotificationsRow")} detail={t("phoneNotificationsDetail")} end={chevron} /></button>
      <Link href="/account/help" onClick={onClose} className={optionClass}><Row icon={icon(CircleHelp)} title={t("phoneHelp")} detail={t("phoneHelpDetail")} end={chevron} /></Link>
      <button type="button" className={optionClass} disabled={busy} onClick={onSignOut}><Row icon={icon(LogOut)} title={t("signOut")} /></button>
    </PhoneSheetContent>
  </PhoneSheet>;
}

/** Home's second row: the search pill (opens the search sheet) and the customize button, as in the reference. Home has no page picker. */
export function PhoneHomeSearchRow({ customizeHref, tabs, tenantId, apps }: { customizeHref?: string; tabs: PhoneTab[]; tenantId?: string; apps?: readonly PhoneApp[] }) {
  const t = useTranslations("ComponentsAppShell"), openCustomize = useCustomizeHome();
  return <div data-phone-search-row="" className="mt-3 flex w-full basis-full gap-2 pb-3 lg:hidden">
    <PhoneSearch tabs={tabs} pill className="" tenantId={tenantId} apps={apps} />
    {customizeHref && <button type="button" onClick={() => openCustomize(customizeHref)} aria-label={t("phoneCustomizeHome")} data-phone-customize=""
      className="grid size-11 shrink-0 place-items-center self-center rounded-[12px] border border-[var(--hv-search-line)] bg-[var(--hv-search)] text-[var(--hv-tab)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><SlidersHorizontal aria-hidden="true" className="size-5 stroke-[1.75]" /></button>}
  </div>;
}

/** The page picker under the title: one sideways-scrolling row, only when the open app has several pages (the compact model's group pages); never on Home. */
export function PhonePagePicker({ id, pages }: { id: string; pages: readonly (Pick<PillRowItem, "id" | "icon" | "active" | "label"> & { href: string })[] }) {
  const t = useTranslations("ComponentsAppShell");
  return <div data-phone-page-picker="" className="mt-2 w-full basis-full pb-2.5 lg:hidden"><PillRow id={id} label={t("phonePages")} items={pages} dock={false} /></div>;
}

/** Opens Home's Customize Home sheet: right here when Home is open, else Home with the sheet asked for. */
function useCustomizeHome() {
  const pathname = usePathname(), router = useRouter();
  return (home: string) => { if (pathname === home) requestCustomizeHome(); else router.push(customizeHomeHref(home)); };
}
