/** Derived from Shadcn UI Kit item tabs7 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1): the phone top bar of the public Discover page, the title pill through PhoneSectionPills. Local changes: docs/ui-sources.md. */
"use client";
import { Compass } from "lucide-react";
import type { PhoneTab } from "@/lib/navigation";
import { PhoneSectionPills } from "@/components/phone-nav/section-pills";

// The personal phone shell (prototype top bar: account, section pill, search) is not built yet; until it is, the public page shows its one pill,
// labelled Discover where the prototype says Browse (founder, 4 Dec 2026).
const tab: PhoneTab = { id: "home", label: "discover", icon: Compass, href: "/discover", active: true,
  sections: [{ id: "discover", label: "discover", items: [], href: "/discover", active: true }] };

export function DiscoverTopBar() {
  return <div className="flex w-full justify-center lg:hidden" data-discover-top-bar=""><div className="flex w-full max-w-[16rem]"><PhoneSectionPills tab={tab} /></div></div>;
}
