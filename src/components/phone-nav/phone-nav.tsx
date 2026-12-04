"use client";
import type { PhoneNavigation } from "@/lib/navigation";
import { PhoneCreateMenu } from "./create-menu";
import { PhonePagePills } from "./page-pills";
import { PhoneTabBar } from "./tab-bar";

export { PhoneSectionPills } from "./section-pills";
export { PhoneSearch } from "./search";
export { PhoneBackButton, PhonePageTitle } from "./page-title";
/**
 * Harvest Mobile phone dock (M1): the open section's page pills with the + button, above the bottom tabs. Phones only (hidden from lg); it
 * floats over the content, which reserves its height. Layout from the founder's prototype; parts from the approved kit items (M0 list rows 1 to 6).
 */
export function PhoneDock({ nav }: { nav: PhoneNavigation }) {
  return <div data-phone-dock className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex flex-col gap-2 px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pl-[calc(0.75rem+env(safe-area-inset-left))] pr-[calc(0.75rem+env(safe-area-inset-right))] lg:hidden">
    {(nav.section || nav.create.length > 0) && <div className="pointer-events-auto flex items-center gap-2">
      {/* The prototype's dock is a grid (pills, then the + in its own column), so the + stays at the right edge even with one page pill. */}
      <div className="flex min-w-0 flex-1">{nav.section && <PhonePagePills section={nav.section} />}</div>
      <PhoneCreateMenu groups={nav.create} />
    </div>}
    <div className="pointer-events-auto"><PhoneTabBar tabs={nav.tabs} /></div>
  </div>;
}
/** Space the content keeps free at the bottom on phones so its last row is not hidden behind the dock (pills row 52px + tabs 64px + gaps). */
export const phoneDockPadding = "max-lg:pb-[calc(9.5rem+env(safe-area-inset-bottom))]";
