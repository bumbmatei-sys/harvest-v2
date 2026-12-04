"use client";
import { useMemo } from "react";
import { resolveFreePhoneNavigation, type FreeDiscoverPage, type FreeTabId } from "@/lib/navigation";
import { FreeAccountMenu } from "./free-account-menu";
import { PhoneDock } from "./phone-nav";
import { PhoneSearch } from "./search";
import { PhoneSectionPills } from "./section-pills";

/**
 * The free (personal) app's phone menu (Harvest Mobile M2): the M1 pieces configured with the free menu definition (`freeTabs`), not copies.
 * Header: profile button, the open tab's section pill (tabs7, PhoneSectionPills) and the app search (sheet6, PhoneSearch). Dock: the open tab's page
 * pills (scroll-shadow11) above the bottom tabs (toggle6, PhoneTabBar), through PhoneDock. Phones only; desktop keeps the page's own header.
 */
export type FreePhoneProps = { tab: FreeTabId; page?: string; signedIn: boolean; name?: string; returnTo: string;
  discover?: { hrefs: Record<FreeDiscoverPage, string>; active: FreeDiscoverPage } };

function useFreeNavigation({ tab, page, signedIn, discover }: FreePhoneProps) {
  return useMemo(() => resolveFreePhoneNavigation({ tab, page, signedIn, discover }), [tab, page, signedIn, discover]);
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
  return <PhoneDock nav={useFreeNavigation(props).nav} />;
}
