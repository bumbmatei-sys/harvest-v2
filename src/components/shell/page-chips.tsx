"use client";
import { useTranslations } from "next-intl";
import { ChipRow } from "@/components/discover/discover-chips";

export type PagePair = "library" | "calendar" | "connect";
const pairs = {
  library: [{ id: "courses", href: "/account/learning" }, { id: "resources", href: "/account/resources" }],
  calendar: [{ id: "all", href: "/account/calendar" }, { id: "events", href: "/account/events" }],
  connect: [{ id: "chats", href: "/account/connect" }, { id: "communities", href: "/account/communities" }],
} as const;

/** The desktop title row of the pair's pages: the rail entry's name on the left, its two views on the right, in the same place on both (founder, 23 Dec 2026). */
export function PageTitle({ pair, current, only }: React.ComponentProps<typeof PageChips>) {
  const t = useTranslations("FreeShell");
  return <div className="flex min-h-11 flex-wrap items-center justify-between gap-3 max-lg:hidden" data-page-title={pair}>
    <h1 className="text-page-title font-semibold tracking-tight">{t(`pageTitle.${pair}`)}</h1>
    <PageChips pair={pair} current={current} only={only} />
  </div>;
}

/** The two views behind one desktop rail entry, as chips (founder, 22 Dec 2026). Desktop only, except Connect's, which the phone shows too (`phone`). */
export function PageChips({ pair, current, only, phone = false }: { /** The copy the phone shows, above its list header. */ phone?: boolean; pair: PagePair; current: string; /** The views this deployment serves; a single one needs no chips. */ only?: readonly string[] }) {
  const t = useTranslations("FreeShell");
  const items = pairs[pair].filter((item) => !only || only.includes(item.id));
  if (items.length < 2) return null;
  // The phone's copy is part of the header band, between the title and the search (globals.css, `data-phone-views`).
  return <div className={phone ? "lg:hidden" : "max-lg:hidden"} data-page-chips={pair} data-phone-views={phone ? "" : undefined}>
    <ChipRow label={t(`views.${pair}`)} labelHidden className={phone ? "compact-chips mx-0 px-0" : "mx-0 px-0"} chips={items.map((item) => ({ id: item.id, label: t(`view.${item.id}`), href: item.href, active: item.id === current }))} />
  </div>;
}
