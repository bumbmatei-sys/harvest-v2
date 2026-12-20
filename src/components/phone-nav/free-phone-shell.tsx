"use client";
import { useEffect, useMemo } from "react";
import { freeTabRow, resolveFreePhoneNavigation, type FreeCreateOptions, type FreeDiscoverPage, type FreeTabId } from "@/lib/navigation";
import { useTranslations } from "next-intl";
import { FreeAccountMenu } from "./free-account-menu";
import { PersonalPhoneDock } from "./personal-dock";
import { PhoneSearch } from "./search";
import { PhoneSectionPills } from "./section-pills";
import { forgetCommunityReturns } from "@/components/communities/community-return";

/**
 * The free (personal) app's phone menu (Harvest Mobile M2): the M1 pieces configured with the free menu definition (`freeTabs`), not copies.
 * Header: profile button, the open tab's section pill (tabs7, PhoneSectionPills) and the app search (sheet6, PhoneSearch). Dock: the open tab's page
 * pills (scroll-shadow11) above the bottom tabs (toggle6, PhoneTabBar), through PhoneDock. Phones only; desktop keeps the page's own header.
 * `create` (FA-3) is what this person can create, read by the page; the + (sheet6, PhoneCreateMenu) shows on the main screens that pass it
 * (`freeCreateEligible`) and only when there is something to create.
 */
export type FreePhoneProps = { /** The unified menu (default); false is the earlier menu (HARVEST_UNIFIED_NAV=disabled), read by the page on the server. */ unified?: boolean; tab: FreeTabId; page?: string; signedIn: boolean; name?: string; returnTo: string;
  discover?: { hrefs: Record<FreeDiscoverPage, string>; active: FreeDiscoverPage }; create?: FreeCreateOptions };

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
  return <div data-free-phone-header="" data-unified-phone="" className="flex w-full flex-wrap items-center gap-x-[10px] lg:hidden">
    <div data-phone-account="" className="-mx-[5px] -my-[0.5px] flex shrink-0"><FreeAccountMenu signedIn={props.signedIn} name={props.name} returnTo={props.returnTo} /></div>
    {nav.tab && <span data-phone-destination="" className="min-w-0 flex-1 truncate text-[21px] leading-[43px] font-[680] tracking-[-0.7px]">{t(nav.tab.label)}</span>}
    <PhoneSearch tabs={search} />
    {nav.tab && <div className="mt-2 flex basis-full"><PhoneSectionPills tab={freeTabRow(nav.tab)} pageMenu /></div>}
  </div>;
}
export function FreePhoneDock(props: FreePhoneProps) {
  // In the free app now: its communities go back to My communities, not to a ministry page remembered earlier in this tab.
  useEffect(() => { forgetCommunityReturns(); }, []);
  const { nav, search } = useFreeNavigation(props);
  return <PersonalPhoneDock name={props.name} nav={nav} search={search} create={nav.create} />;
}
