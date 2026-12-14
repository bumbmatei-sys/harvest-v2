"use client";
import { useEffect, useMemo } from "react";
import { resolveFreePhoneNavigation, type FreeCreateOptions, type FreeDiscoverPage, type FreeTabId } from "@/lib/navigation";
import { FreeAccountMenu } from "./free-account-menu";
import { PhoneDock } from "./phone-nav";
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
export type FreePhoneProps = { tab: FreeTabId; page?: string; signedIn: boolean; name?: string; returnTo: string;
  discover?: { hrefs: Record<FreeDiscoverPage, string>; active: FreeDiscoverPage }; create?: FreeCreateOptions };

function useFreeNavigation({ tab, page, signedIn, discover, create }: FreePhoneProps) {
  return useMemo(() => resolveFreePhoneNavigation({ tab, page, signedIn, discover, create }), [tab, page, signedIn, discover, create]);
}
export function FreePhoneHeader(props: FreePhoneProps) {
  const { nav, search } = useFreeNavigation(props);
  return <div data-free-phone-header="" className="flex w-full items-center gap-[9px] lg:hidden">
    <div className="flex shrink-0"><FreeAccountMenu signedIn={props.signedIn} name={props.name} returnTo={props.returnTo} /></div>
    {nav.tab && <PhoneSectionPills tab={nav.tab} />}
    <PhoneSearch tabs={search} />
  </div>;
}
export function FreePhoneDock(props: FreePhoneProps) {
  // In the free app now: its communities go back to My communities, not to a ministry page remembered earlier in this tab.
  useEffect(() => { forgetCommunityReturns(); }, []);
  return <PhoneDock nav={useFreeNavigation(props).nav} />;
}
