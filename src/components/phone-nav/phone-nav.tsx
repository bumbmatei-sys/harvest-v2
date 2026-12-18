"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { phoneDockRow, type PhoneNavigation } from "@/lib/navigation";
import { PhoneCreateMenu } from "./create-menu";
import { PhoneFab } from "./phone-fab";
import { PhonePagePills } from "./page-pills";
import { resetScrollChrome, useScrollChrome } from "./scroll-chrome";
import { PhoneTabBar } from "./tab-bar";

export { PhoneSectionPills } from "./section-pills";
export { PhoneSearch } from "./search";
export { PhoneBackButton, PhonePageTitle } from "./page-title";
export { useScrollChrome } from "./scroll-chrome";
/**
 * Harvest Mobile phone dock (M1): the open section's page pills with the + button (section home pages only), above the bottom tabs. Phones only (hidden from lg); it
 * floats over the content, which reserves its height. Layout from the founder's prototype; parts from the approved kit items (M0 list rows 1 to 6).
 */
export function PhoneDock({ nav }: { nav: PhoneNavigation }) {
  // The + shows only on the Home tab's section home pages (Overview, Office, Ministry); every other page has its own create control (founder,
  // 4 Dec 2026: "that plus button should only be in the main screens, not when a section or a feature is opened"). The free app picks its own
  // main screens (`createHere`, FA-3). The pills start at the left and size to their content, with or without the + (prototype "Shared layout",
  // FA-1; they were centred before).
  // A section with one page for this person draws no pill row (founder, 11 Dec 2026); the content's bottom space follows (`data-dock-row`, globals.css).
  const unified = nav.pagePills === false;
  const { pills, create } = phoneDockRow(nav), row = pills !== null || (create && !unified);
  // Scrolling down slides the tab bar away and the pill row down into its place; scrolling up brings both back (founder, 12 Dec 2026;
  // scroll-chrome.ts, globals.css). A new page starts with the tab bar shown.
  useScrollChrome();
  const pathname = usePathname();
  useEffect(() => { resetScrollChrome(); }, [pathname]);
  return <div data-phone-dock data-dock-row={row ? "" : undefined} data-unified-dock={unified ? "" : undefined} className={unified ? "pointer-events-none fixed inset-x-0 bottom-0 z-40 flex flex-col gap-2 pt-2 pb-[calc(14px+env(safe-area-inset-bottom))] pl-[calc(15px+env(safe-area-inset-left))] pr-[calc(15px+env(safe-area-inset-right))] lg:hidden" : "pointer-events-none fixed inset-x-0 bottom-0 z-40 flex flex-col gap-2 px-3.5 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pl-[calc(0.875rem+env(safe-area-inset-left))] pr-[calc(0.875rem+env(safe-area-inset-right))] lg:hidden"}>
    {row && <div className="pointer-events-auto flex items-center gap-2">
      {/* The prototype's dock is a grid (pills, then the + in its own column), so the + stays at the right edge even with one page pill. */}
      <div className="flex min-w-0 flex-1">{pills && <PhonePagePills section={pills} />}</div>
      {create && !unified && <PhoneCreateMenu groups={nav.create} />}
    </div>}
    {create && unified && <div className="pointer-events-none absolute right-5 bottom-[calc(89px+env(safe-area-inset-bottom))]"><PhoneFab groups={nav.create} /></div>}
    <div data-phone-tabs-slot className="pointer-events-auto"><PhoneTabBar tabs={nav.tabs} unified={unified} /></div>
  </div>;
}
export { phoneDockPadding } from "./dock-padding";
