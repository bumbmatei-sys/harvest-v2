"use client";
import { navigationBlocked } from "@/hooks/use-unsaved-changes-guard";
import { ExtraMenuRowContext } from "@/components/extra-menu-row";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type ReactNode, useContext } from "react";
import { subscribeTitleAction, titleAction } from "./title-action";
import { useTranslations } from "next-intl";
import { Check, SlidersHorizontal, ChevronRight, LogOut, Plus, type LucideIcon } from "lucide-react";
import { ArrowDownIcon, BellIcon, ConnectIcon, PeopleIcon, SettingsIcon, type AppIcon } from "@/lib/phone-icons";
import { useSettings } from "@/components/settings/settings-context";
import { SettingsLink } from "@/components/settings/settings-link";
import { ownsMinistry, personalHomePath } from "@/lib/ministry-landing";
import { useClosingMinistries } from "@/components/ministry-closing/closing-ministries";
import { ministryHref, ministryInitials, switcherRoleKey, type SwitcherMinistry } from "@/lib/ministry-switcher";
import { cn } from "@/lib/utils";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "./phone-sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMyPhoto } from "@/hooks/use-my-photo";
import { PhoneNotifications, requestNotifications } from "./notifications-button";
import { useHeaderMore } from "./header-more";
import { PhoneMoreSheet } from "./phone-more-sheet";
import { customizeHomeHref, requestCustomizeHome } from "@/components/home/customize-home-event";
import { usePathname, useRouter } from "next/navigation";
import type { PillRowItem } from "./page-pills";
import { PhoneSearch } from "./search";
import type { PhoneTab } from "@/lib/navigation";
import type { PhoneApp } from "@/lib/phone-apps";
import { initials as nameInitials } from "@/lib/initials";
import { phoneTitleMenu } from "@/lib/phone-title";

const initialsOf = (name: string) => nameInitials(name, 2, "?");
const logoTile = "grid size-[30px] shrink-0 place-items-center overflow-hidden rounded-[9px] border border-[var(--hv-logo-line)] bg-[image:var(--hv-logo-grad)] text-[var(--hv-logo-fg)]";
const markTile = "grid size-[30px] shrink-0 place-items-center overflow-hidden rounded-[9px] border border-[var(--hv-logo-line)] bg-muted text-xs font-semibold text-foreground";
/** The ministry's mark: its own picture when it has one, else its initials. Harvest's wheat stands for Harvest only. */
export function MinistryMark({ name, logoUrl }: { name: string; logoUrl?: string | null }) {
  // A picture that cannot be read (held by the file check, or gone) falls back to the initials; a new address is tried again.
  const [failed, setFailed] = useState<string | null>(null);
  return <span aria-hidden="true" data-ministry-mark="" className={markTile}>{logoUrl && failed !== logoUrl
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={logoUrl} alt="" className="size-full object-cover" onError={() => setFailed(logoUrl)} ref={(image) => { if (image?.complete && image.naturalWidth === 0) setFailed(logoUrl); }} />
    : ministryInitials(name)}</span>;
}
/** The profile avatar: the theme's primary colour with its matching foreground, with its online dot where asked (the header button). */
export function ProfileAvatar({ name, size, online = false, image }: { name: string; size: "header" | "large" | "row"; online?: boolean; /** Drawn for something other than the signed-in person: its picture, or null for its initials. */ image?: string | null }) {
  const mine = useMyPhoto(), photo = image === undefined ? mine : image;
  return <span aria-hidden="true" className={cn("relative grid shrink-0 place-items-center rounded-full bg-[image:var(--hv-avatar-grad)] font-semibold text-[var(--hv-avatar-fg)]", size === "large" ? "size-12 text-base" : size === "row" ? "size-10 text-sm" : "size-[34px] text-[13px]")}>
    {photo ? <Avatar className="size-full"><AvatarImage src={photo} alt="" className="object-cover" /><AvatarFallback className="bg-transparent">{initialsOf(name)}</AvatarFallback></Avatar> : initialsOf(name)}{online && <span data-online="" className="absolute right-0 bottom-0 size-2.5 rounded-full border-2 border-[var(--hv-header)] bg-[var(--hv-online)]" />}
  </span>;
}

/**
 * The phone top bar, first row (founder, 31 Dec 2026): the profile picture (the account sheet) on the left, the title in the middle, the bell with its
 * dot on the right. Home shows the ministry's name; every other screen its title, with a chevron only when it opens something (`phoneTitleMenu`). The search and the page
 * picker is the title's page sheet (`PagesSheet`), for apps with two or more pages. Everything is the shared PhoneSheet, so every phone menu stays one pattern.
 */
export type PhonePage = Pick<PillRowItem, "id" | "icon" | "active" | "label"> & { href: string };

export function PhoneHeaderRow({ home, title, pageTitle, pagesTitle, pages = [], ministryName, ministries, selected, tenantId, name, email, busy, onSignOut }: {
  home: boolean; /** The open app's pages: with several, the title opens them as a sheet (the reference's "People ▾"), and no page strip is drawn. */ pages?: readonly PhonePage[]; title: string; ministryName: string; ministries: readonly SwitcherMinistry[]; selected?: string; tenantId: string; name: string; email: string; busy: boolean; onSignOut: () => void; /** The open page's own name, where the header names the page rather than its app. */ pageTitle?: string;
  /** The list's heading where it holds more than the open app (a drawer tile: "Workspace"). */ pagesTitle?: string;
}) {
  const t = useTranslations("ComponentsAppShell");
  const [sheet, setSheet] = useState<"switcher" | "account" | "pages" | null>(null);
  const picker = !home && pages.length > 1;
  const published = useSyncExternalStore(subscribeTitleAction, titleAction, () => null), own = home ? null : published;
  const menu = phoneTitleMenu({ home, homeOpens: null, published: Boolean(own), pages: pages.length });
  const close = () => setSheet(null);
  const more = useHeaderMore();
  const identity = "relative col-start-2 row-start-1 flex min-h-11 min-w-0 max-w-full items-center justify-center gap-2 justify-self-center";
  const body = <>
    <span data-phone-destination="" className="min-w-0 truncate text-[17px] font-semibold tracking-[-0.65px]">{home ? ministryName : own?.title ?? pageTitle ?? title}</span>
    {menu === "pages" || menu === "action" ? <><ArrowDownIcon className="size-4 shrink-0 text-[var(--hv-tab)]" /><span className="sr-only">{t("phonePages")}</span></> : null}
  </>;
  // The founder's top row (31 Dec 2026): picture left, title in the middle of the screen, bell right, nothing around either (globals.css, [data-top-row]).
  return <div data-phone-header-row="" data-top-row="" data-top-more={more ? "" : undefined} className="grid w-full items-center gap-x-2 lg:hidden">
    <button type="button" data-phone-account="" aria-label={t("accountMenu")} aria-haspopup="dialog" onClick={() => setSheet("account")}
      className="relative col-start-1 row-start-1 flex size-11 items-center justify-self-start rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <ProfileAvatar name={name} size="header" online />
    </button>
    {menu
      ? <button type="button" data-phone-identity="" onClick={() => own ? own.run(pages) : setSheet("pages")} aria-haspopup="dialog" data-testid={own ? "phone-folder-picker" : undefined}
        className={cn(identity, "rounded-[12px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")}>{body}</button>
      : <div data-phone-identity="" className={identity}>{body}</div>}
    <div data-top-actions="" className="col-start-3 row-start-1 flex items-center justify-self-end">
      {more && <PhoneMoreSheet title={more} className="size-11" />}
      <PhoneNotifications tenantId={tenantId} />
    </div>
    {picker && <PagesSheet open={sheet === "pages"} onClose={close} title={pagesTitle ?? title} pages={pages} />}
    <SwitcherSheet open={sheet === "switcher"} onClose={close} name={name} ministries={ministries} selected={selected} />
    <AccountSheet open={sheet === "account"} onClose={close} onSwitch={() => setSheet("switcher")} name={name} email={email} ministries={ministries} selected={selected} tenantId={tenantId} busy={busy} onSignOut={onSignOut} />
  </div>;
}

/** The open app's pages as a sheet (the title's "People ▾"), the current one checked; shared by the ministry and the personal app. */
export function PagesSheet({ open, onClose, title, pages }: { open: boolean; onClose: () => void; title: string; pages: readonly PhonePage[] }) {
  const t = useTranslations("ComponentsAppShell");
  return <PhoneSheet open={open} onOpenChange={(value) => { if (!value) onClose(); }}>
    <PhoneSheetContent fit title={title} closeLabel={t("phoneBack")} data-phone-page-sheet="">
      {pages.map((page) => { const Icon = page.icon; return <Link key={page.id} href={page.href} onClick={onClose} aria-current={page.active ? "page" : undefined} className={optionClass}>
        <Row icon={Icon ? <Icon aria-hidden="true" className="size-[21px] shrink-0 stroke-[1.75]" /> : null} title={page.label} end={page.active ? <Check aria-hidden="true" className="size-5 text-[var(--hv-blue)]" /> : undefined} /></Link>; })}
    </PhoneSheetContent>
  </PhoneSheet>;
}

function Row({ icon, title, detail, end, className }: { icon: ReactNode; title: string; detail?: string; end?: ReactNode; className?: string }) {
  return <>{icon}<span className={cn("min-w-0 flex-1 text-left", className)}><span className="block truncate">{title}</span>{detail && <span className="block truncate text-xs text-[var(--hv-count)]">{detail}</span>}</span>{end}</>;
}
const optionClass = cn(phoneSheetOption, "h-auto min-h-[56px] py-2");

/** The person's ministries, the current one checked, then "Start a ministry" for someone who owns none; with the list's loading and failed states. */
function MinistryRows({ ministries, selected, failed = false, onRetry, onClose }: { ministries: readonly SwitcherMinistry[] | null; selected?: string; failed?: boolean; onRetry?: () => void; onClose: () => void }) {
  const t = useTranslations("ComponentsAppShell"), closing = useClosingMinistries();
  const roleDetail = (item: SwitcherMinistry) => { const key = switcherRoleKey(item.role); const role = key ? t(`roles.${key}`) : item.role; return item.memberCount === undefined ? role : t("roleAndMembers", { role, members: t("memberCount", { count: item.memberCount }) }); };
  if (ministries === null) return failed
    ? <div className="flex flex-col items-start gap-2 py-3"><p role="alert" className="text-sm text-destructive">{t("ministriesFailed")}</p><Button type="button" variant="outline" className="min-h-11" onClick={onRetry}>{t("ministriesRetry")}</Button></div>
    : <div role="status" className="space-y-3 py-3" data-switcher-loading=""><span className="sr-only">{t("ministriesLoading")}</span><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>;
  return <>
    {ministries.map((item) => <Link key={item.tenantId} href={ministryHref(item.tenantId)} onClick={onClose} aria-current={item.tenantId === selected ? "true" : undefined} className={optionClass}>
      <Row icon={<MinistryMark name={item.name} logoUrl={item.logoUrl} />} title={item.name} detail={roleDetail(item)} end={item.tenantId === selected ? <Check aria-hidden="true" className="size-5 text-[var(--hv-count)]" /> : undefined} />
    </Link>)}
    {closing.map((item) => <Link key={item.tenantId} href={item.href} onClick={onClose} className={optionClass} data-closing-row="">
      <Row icon={<MinistryMark name={item.name} />} title={item.name} detail={item.detail} />
    </Link>)}
    {ministries.length === 0 && closing.length === 0 && <p role="status" className="py-3 text-sm text-[var(--hv-count)]">{t("noMinistries")}</p>}
    {/* One owned ministry per account (17 Dec 2026): an owner is not offered another one. */}
    {!ownsMinistry(ministries) && <Link href="/workspaces/new" onClick={onClose} className={optionClass}><Row icon={<span aria-hidden="true" className={logoTile}><Plus className="size-4" /></span>} title={t("phoneStartMinistry")} detail={t(ministries.length ? "phoneStartMinistryDetail" : "phoneStartFirstMinistryDetail")} /></Link>}
  </>;
}

/** "Switch account": the personal app, the ministries (the current one checked) and starting a ministry. */
export function SwitcherSheet({ open, onClose, name, ministries, selected, failed = false, onRetry }: { open: boolean; onClose: () => void; name: string; /** Null: not known yet (loading, or `failed`). */ ministries: readonly SwitcherMinistry[] | null; selected?: string; failed?: boolean; onRetry?: () => void }) {
  const t = useTranslations("ComponentsAppShell");
  const inMinistry = ministries?.some((item) => item.tenantId === selected) ?? false;
  const person = name || t("phoneSwitcherPersonal");
  return <PhoneSheet open={open} onOpenChange={(value) => { if (!value) onClose(); }}>
    <PhoneSheetContent fit title={t("phoneSwitchAccountTitle")} closeLabel={t("phoneBack")} data-phone-switcher="">
      <p className="mt-4 mb-1 text-xs font-medium text-[var(--hv-count)]">{t("phoneSwitcherPersonal")}</p>
      <Link href={personalHomePath} onClick={onClose} aria-current={!inMinistry ? "true" : undefined} className={optionClass}>
        <Row icon={<ProfileAvatar name={person} size="header" />} title={person} detail={t("phoneSwitcherPersonalDetail")} end={!inMinistry ? <Check aria-hidden="true" className="size-5 text-[var(--hv-count)]" /> : undefined} />
      </Link>
      <p className="mt-4 mb-1 text-xs font-medium text-[var(--hv-count)]">{t("phoneSwitcherMinistries")}</p>
      <MinistryRows ministries={ministries} selected={selected} failed={failed} onRetry={onRetry} onClose={onClose} />
      <p className="my-4 text-center text-xs text-[var(--hv-count)]">{t("phoneSwitcherFooter")}</p>
    </PhoneSheetContent>
  </PhoneSheet>;
}

/**
 * The account sheet: who is signed in and the account's own places, each an existing screen. In the personal app (`places`) it is also the switcher: the person,
 * checked, and their ministries stand above the rows; on the personal Home the Customize Home and Notifications rows are left out, as both have a button there.
 */
export function AccountSheet({ open, onClose, onSwitch, name, email = "", ministries = [], selected, tenantId, busy, error, onSignOut, places, home = false }: {
  open: boolean; onClose: () => void; onSwitch?: () => void; name: string; email?: string; ministries?: readonly SwitcherMinistry[]; selected?: string;
  places?: { ministries: readonly SwitcherMinistry[] | null; failed: boolean; onRetry: () => void }; home?: boolean;
  /** The open ministry; none: the personal app, whose Settings, Customize Home and Notifications are its own screens. */ tenantId?: string; busy: boolean; error?: string; onSignOut: () => void;
}) {
  const t = useTranslations("ComponentsAppShell");
  const settings = useSettings(), openCustomize = useCustomizeHome(), router = useRouter(), extra = useContext(ExtraMenuRowContext);
  // The sheet has a Settings row: its code is on the way while the person reads the sheet.
  useEffect(() => { if (open) settings?.warm(); }, [open, settings]);
  const current = ministries.find((item) => item.tenantId === selected);
  const key = current ? switcherRoleKey(current.role) : null;
  const detail = current ? `${current.name} · ${key ? t(`roles.${key}`) : current.role}` : t("phonePersonalAccount");
  const icon = (Icon: AppIcon | LucideIcon) => <Icon aria-hidden="true" className="size-[21px] shrink-0 stroke-[1.75]" />;
  const chevron = <ChevronRight aria-hidden="true" className="size-4 text-[var(--hv-count)]" />;
  // Switching lives here only (founder, 26 Dec 2026). With nothing to switch to (or a failed load), the personal app keeps MinistryRows in this sheet.
  const closing = useClosingMinistries(), personalOnly = Boolean(places?.failed) || (places?.ministries?.length === 0 && closing.length === 0);
  const switchRow = (now: string) => <button type="button" className={optionClass} data-switch-account="" onClick={onSwitch}><Row icon={icon(PeopleIcon)} title={t("phoneSwitchAccountTitle")} detail={now} end={chevron} /></button>;
  return <PhoneSheet open={open} onOpenChange={(value) => { if (!value) onClose(); }}>
    <PhoneSheetContent fit title={t("phoneYourAccount")} closeLabel={t("phoneBack")} data-phone-account-sheet="">
      {places ? <>
        <Link href={personalHomePath} onClick={onClose} aria-current="true" data-account-identity="" className="mb-2 flex min-h-11 items-center gap-3 rounded-[15px] border border-[var(--hv-line)] bg-card p-[15px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <ProfileAvatar name={name} size="large" />
          <span className="min-w-0 flex-1"><b className="block truncate text-[17px] tracking-tight">{name}</b><span className="block truncate text-xs text-[var(--hv-count)]">{email || t("phonePersonalAccount")}</span></span>
          <Check aria-hidden="true" className="size-5 shrink-0 text-[var(--hv-count)]" />
        </Link>
        {personalOnly ? <>
          <p className="mt-3 mb-1 text-xs font-medium text-[var(--hv-count)]">{t("phoneSwitcherMinistries")}</p>
          <MinistryRows ministries={places.ministries} failed={places.failed} onRetry={places.onRetry} onClose={onClose} />
          <div aria-hidden="true" className="my-2 border-t border-[var(--hv-line)]" />
        </> : switchRow(t("phoneSwitcherPersonal"))}
      </> : <>
        <div data-account-identity="" className="mb-2 flex items-center gap-3 rounded-[15px] border border-[var(--hv-line)] bg-card p-[15px]">
          <ProfileAvatar name={name} size="large" />
          <span className="min-w-0"><b className="block truncate text-[17px] tracking-tight">{name}</b><span className="block truncate text-xs text-[var(--hv-count)]" title={email}>{detail}</span></span>
        </div>
        {switchRow(current?.name ?? t("phoneSwitcherPersonal"))}
      </>}
      <button type="button" className={optionClass} onClick={() => { onClose(); if (settings) settings.open(undefined, null); else if (!navigationBlocked("/account/preferences")) router.push("/account/preferences"); }}><Row icon={icon(SettingsIcon)} title={t("settings")} detail={t("phoneSettingsDetail")} end={chevron} /></button>
      {!home && <>
        <button type="button" className={optionClass} onClick={() => { onClose(); openCustomize(tenantId ? `/workspaces/${tenantId}/home` : personalHomePath); }}><Row icon={icon(SlidersHorizontal)} title={t("phoneCustomizeHome")} detail={t("phoneCustomizeHomeDetail")} end={chevron} /></button>
        <button type="button" className={optionClass} onClick={() => { onClose(); if (tenantId) requestNotifications(); else if (!navigationBlocked("/account/notifications")) router.push("/account/notifications"); }}><Row icon={icon(BellIcon)} title={t("phoneNotificationsRow")} detail={t("phoneNotificationsDetail")} end={chevron} /></button>
      </>}
      {extra && <Link href={extra.href} prefetch={false} onClick={onClose} className={optionClass} data-extra-row=""><Row icon={icon(PeopleIcon)} title={extra.label} end={chevron} /></Link>}
      <SettingsLink section="help" alone href="/account/help" onClick={onClose} className={optionClass}><Row icon={icon(ConnectIcon)} title={t("phoneHelp")} detail={t("phoneHelpDetail")} end={chevron} /></SettingsLink>
      {error && <p role="alert" className="py-2 text-sm text-destructive">{error}</p>}
      <button type="button" className={optionClass} disabled={busy} onClick={onSignOut}><Row icon={icon(LogOut)} title={t("signOut")} /></button>
    </PhoneSheetContent>
  </PhoneSheet>;
}

/** Home's second row: the search pill (opens the search sheet) and the customize button, as in the reference. Home has no page picker. */
export function PhoneHomeSearchRow({ customizeHref, tabs, tenantId, apps }: { customizeHref?: string; tabs: PhoneTab[]; tenantId?: string; apps?: readonly PhoneApp[] }) {
  const t = useTranslations("ComponentsAppShell"), openCustomize = useCustomizeHome();
  return <div data-phone-search-row="" className="mt-2.5 flex w-full basis-full gap-2 pb-4 lg:hidden">
    <PhoneSearch tabs={tabs} pill className="" tenantId={tenantId} apps={apps} />
    {customizeHref && <button type="button" onClick={() => openCustomize(customizeHref)} aria-label={t("phoneCustomizeHome")} data-phone-customize=""
      className="grid size-11 shrink-0 place-items-center self-center rounded-[12px] border-0 bg-[var(--hv-search-fill,var(--muted))] text-[var(--hv-tab)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><SlidersHorizontal aria-hidden="true" className="size-5 stroke-[1.75]" /></button>}
  </div>;
}


/** Opens Home's Customize Home sheet: right here when Home is open, else Home with the sheet asked for. */
function useCustomizeHome() {
  const pathname = usePathname(), router = useRouter();
  return (home: string) => { if (pathname === home) requestCustomizeHome(); else if (!navigationBlocked(customizeHomeHref(home))) router.push(customizeHomeHref(home)); };
}
