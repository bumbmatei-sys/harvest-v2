"use client";
import { useEffect, useMemo } from "react";
import { resolveFreePhoneNavigation, type FreeCreateOptions, type FreeDiscoverPage, type FreeTabId, type PhoneTab } from "@/lib/navigation";
import { useTranslations } from "next-intl";
import { FreeAccountMenu } from "./free-account-menu";
import { PersonalHeaderRow } from "./personal-header";
import { PhoneHomeSearchRow } from "./phone-header";
import { resolveCompactPhone } from "@/lib/compact-phone-navigation";
import { PersonalPhoneDock } from "./personal-dock";
import { PhoneSearch } from "./search";
import { personalHomePath } from "@/lib/ministry-landing";
import { personalApps, type PersonalAppGates } from "@/lib/phone-apps";
import { PhoneSectionPills } from "./section-pills";
import { forgetCommunityReturns } from "@/components/communities/community-return";

/**
 * The free (personal) app's phone menu (Harvest Mobile M2): the M1 pieces configured with the free menu definition (`freeTabs`), not copies.
 * Header: profile button, the open tab's section pill (tabs7, PhoneSectionPills) and the app search (sheet6, PhoneSearch). Dock: the open tab's page
 * pills (scroll-shadow11) above the bottom tabs (the app dock). Phones only; desktop keeps the page's own header.
 * `create` (FA-3) is what this person can create, read by the page; the + (sheet6, PhoneCreateMenu) shows on the main screens that pass it
 * (`freeCreateEligible`) and only when there is something to create.
 */
export type FreePhoneProps = { /** The unified menu (default); false is the earlier menu (HARVEST_UNIFIED_NAV=disabled), read by the page on the server. */ unified?: boolean;
  /** Which gated personal screens open here (`personalAppGates`, read by the page on the server); a closed or missing gate hides its tile. */ apps?: PersonalAppGates; tab: FreeTabId; page?: string; signedIn: boolean; name?: string; returnTo: string;
  discover?: { hrefs: Record<FreeDiscoverPage, string>; active: FreeDiscoverPage }; create?: FreeCreateOptions;
  /** The header title when the screen's grid tile can be hidden (a closed gate) while the screen itself still opens. */ title?: string };

function useFreeNavigation({ tab, page, signedIn, discover, create, unified = true }: FreePhoneProps) {
  return useMemo(() => resolveFreePhoneNavigation({ tab, page, signedIn, discover, create, unified }), [tab, page, signedIn, discover, create, unified]);
}
/**
 * The free app's one-row header (founder's People reference, 18 Dec 2026): the profile button, the open tab as the title and search, then the open tab's pages as
 * plain underline tabs (`freeTabRow`) under it. The page's frame supplies the rule, the header colour and the padding (`freePhoneHeaderClass`).
 */
export function FreePhoneHeader(props: FreePhoneProps) {
  const { nav, search } = useFreeNavigation(props), t = useTranslations("ComponentsAppShell");
  if (props.unified === false) return <div data-free-phone-header="" className="flex w-full items-center gap-[9px] lg:hidden">
    <div className="flex shrink-0"><FreeAccountMenu signedIn={props.signedIn} name={props.name} returnTo={props.returnTo} initial={false} /></div>
    {nav.tab && <PhoneSectionPills tab={nav.tab} />}
    <PhoneSearch tabs={search} />
  </div>;
  const model = resolveCompactPhone({ mode: "personal", nav, search });
  const active = model.active ?? null, group = [...model.fixed, ...model.tools].find((item) => item.id === active);
  // The open app's own label (My communities, not the ministry grid's Communities).
  // A tool outside the compact menu model (Prayer, Churches, Calendar) is named by the grid tile whose screen is open.
  const drawn = personalApps(model, props.returnTo, props.apps), all = [...drawn.fixed, ...drawn.apps], label = (all.find((app) => app.id === active) ?? all.find((app) => app.active))?.label ?? active;
  const pages = group?.pages ?? [];
  return <div data-free-phone-header="" data-unified-phone="" className="flex w-full flex-wrap items-center gap-x-[10px] lg:hidden">
    <PersonalHeaderRow home={active === "home"} title={props.title ?? (label ? t(`phoneApps.${label}` as never) : "")} pages={pages.map((page) => ({ id: page.id, href: page.href, icon: page.icon, active: page.active, label: t(page.label) }))} name={props.name} signedIn={props.signedIn} returnTo={props.returnTo} />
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
  return <PersonalPhoneDock name={props.name} nav={nav} search={search} create={nav.create} gates={props.apps} />;
}
