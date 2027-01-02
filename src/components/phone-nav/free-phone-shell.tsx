"use client";
import { useEffect, useMemo } from "react";
import { Church, UserRound } from "lucide-react";
import { resolveFreePhoneNavigation, type FreeCreateOptions, type FreeDiscoverLinks, type FreeTabId, type PhoneTab } from "@/lib/navigation";
import { useTranslations } from "next-intl";
import { FreeAccountMenu } from "./free-account-menu";
import { PersonalHeaderRow } from "./personal-header";
import { PhoneHomeSearchRow, type PhonePage } from "./phone-header";
import { resolveCompactPhone } from "@/lib/compact-phone-navigation";
import { PersonalPhoneDock } from "./personal-dock";
import { PhoneSearch } from "./search";
import { personalHomePath } from "@/lib/ministry-landing";
import { personalApps, type PersonalAppGates } from "@/lib/phone-apps";
import { PhoneSectionPills } from "./section-pills";
import { forgetCommunityReturns } from "@/components/communities/community-return";
import { FollowSystemTheme } from "@/components/theme-controls";

/**
 * The free (personal) app's phone menu (Harvest Mobile M2): the M1 pieces configured with the free menu definition (`freeTabs`), not copies.
 * Header: profile button, the open tab's section pill (tabs7, PhoneSectionPills) and the app search (sheet6, PhoneSearch). Dock: the open tab's page
 * pills (scroll-shadow11) above the bottom tabs (the app dock). Phones only; desktop keeps the page's own header.
 * `create` (FA-3) is what this person can create in their communities, read by the page. With the unified menu the + (PhoneCreateMenu) is on every signed-in
 * screen and `create` adds the community rows; the earlier menu shows it only where `freeCreateEligible` allows and there is something to create.
 */
export type FreePhoneProps = { /** The unified menu (default); false is the earlier menu (HARVEST_UNIFIED_NAV=disabled), read by the page on the server. */ unified?: boolean;
  /** Which gated personal screens open here (`personalAppGates`, read by the page on the server); a closed or missing gate hides its tile. */ apps?: PersonalAppGates; tab: FreeTabId; page?: string; signedIn: boolean; name?: string; returnTo: string;
  discover?: FreeDiscoverLinks; create?: FreeCreateOptions;
  /** The header title of a screen outside the free navigation (Serving), which no page of the menu names. */ title?: string;
  /** Both Churches and Ministers directories are enabled: the header title opens the Directory sheet switching between them. */ directorySwitch?: boolean };

function useFreeNavigation({ tab, page, signedIn, discover, create, unified = true, apps }: FreePhoneProps) {
  const tools = apps?.tools === true;
  return useMemo(() => resolveFreePhoneNavigation({ tab, page, signedIn, discover, create, unified, tools }), [tab, page, signedIn, discover, create, unified, tools]);
}
/**
 * The free app's one-row header (founder's People reference, 18 Dec 2026): the profile button, the open tab as the title and search, then the open tab's pages as
 * plain underline tabs (`freeTabRow`) under it. The page's frame supplies the rule, the header colour and the padding (`freePhoneHeaderClass`).
 */
export function FreePhoneHeader(props: FreePhoneProps) {
  const { nav, search } = useFreeNavigation(props), t = useTranslations("ComponentsAppShell"), directories = useTranslations("Directories");
  if (props.unified === false) return <div data-free-phone-header="" className="flex w-full items-center gap-[9px] lg:hidden">
    <div className="flex shrink-0"><FreeAccountMenu signedIn={props.signedIn} name={props.name} returnTo={props.returnTo} initial={false} notes={props.apps?.tools === true} /></div>
    {nav.tab && <PhoneSectionPills tab={nav.tab} />}
    <PhoneSearch tabs={search} />
  </div>;
  const model = resolveCompactPhone({ mode: "personal", nav, search });
  const active = model.active ?? null, group = [...model.fixed, ...model.tools].find((item) => item.id === active);
  // The open app's own label.
  const drawn = personalApps(model, props.returnTo, props.apps);
  // A screen outside the menu's own pages (Churches, Calendar, Connect) is named by the app it belongs to, so the header is never just the arrow.
  const label = [...drawn.fixed, ...drawn.apps].find((app) => app.id === active)?.label ?? active ?? [...drawn.fixed, ...drawn.apps].find((app) => app.active)?.label;
  const directoryPages: PhonePage[] | null = props.directorySwitch && (props.returnTo.startsWith("/account/churches") || props.returnTo.startsWith("/account/ministers"))
    ? [
        { id: "churches", href: "/account/churches", icon: Church, active: props.returnTo.startsWith("/account/churches"), label: directories("churches") },
        { id: "ministers", href: "/account/ministers", icon: UserRound, active: props.returnTo.startsWith("/account/ministers"), label: directories("ministers") },
      ]
    : null;
  const pages: PhonePage[] = directoryPages ?? (active === "discover" ? [] : (group?.pages ?? []).map((page) => ({ id: page.id, href: page.href, icon: page.icon, active: page.active, label: t(page.label) })));
  return <div data-free-phone-header="" data-unified-phone="" className="flex w-full flex-wrap items-center gap-x-[10px] lg:hidden">
    <PersonalHeaderRow apps={[...drawn.fixed, ...drawn.apps].map((app) => ({ href: app.href, label: app.label }))} notes={props.apps?.tools === true} home={active === "home"} title={props.title ?? (label ? t(`phoneApps.${label}` as never) : "")} pages={pages} name={props.name} signedIn={props.signedIn} returnTo={props.returnTo} />
    {active === "home" && <PhoneHomeSearchRow customizeHref={personalHomePath} tabs={search as PhoneTab[]} apps={homeSearchApps(model, props.apps)} />}
  </div>;
}
/** The apps Search offers on Home: the dock's destinations after Home, then the grid's tools that open a screen. */
function homeSearchApps(model: Parameters<typeof personalApps>[0], gates: PersonalAppGates | undefined) {
  const { fixed, apps } = personalApps(model, personalHomePath, gates);
  return [...fixed.filter((app) => app.id !== "home"), ...apps.filter((app) => app.href !== null)].map((app) => ({ ...app, active: false }));
}
export function FreePhoneDock(props: FreePhoneProps) {
  // In the free app now: its communities go back to My communities, not to a ministry page remembered earlier in this tab.
  useEffect(() => { forgetCommunityReturns(); }, []);
  const { nav, search } = useFreeNavigation(props);
  // "System" follows the device while a personal page is open; no theme control is mounted on a phone.
  return <><FollowSystemTheme /><PersonalPhoneDock name={props.name} nav={nav} search={search} create={nav.create} gates={props.apps} /></>;
}
