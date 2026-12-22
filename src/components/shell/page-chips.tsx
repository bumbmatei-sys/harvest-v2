"use client";
import { useTranslations } from "next-intl";
import { ChipRow } from "@/components/discover/discover-chips";

export type PagePair = "library" | "calendar";
const pairs = {
  library: [{ id: "courses", href: "/account/learning" }, { id: "resources", href: "/account/resources" }],
  calendar: [{ id: "all", href: "/account/calendar" }, { id: "events", href: "/account/events" }],
} as const;

/** The two views behind one desktop rail entry, as chips (founder, 22 Dec 2026). Desktop only: the phone reaches each from its app grid. */
export function PageChips({ pair, current, only }: { pair: PagePair; current: string; /** The views this deployment serves; a single one needs no chips. */ only?: readonly string[] }) {
  const t = useTranslations("FreeShell");
  const items = pairs[pair].filter((item) => !only || only.includes(item.id));
  if (items.length < 2) return null;
  return <div className="max-lg:hidden" data-page-chips={pair}>
    <ChipRow label={t(`views.${pair}`)} labelHidden className="mx-0 px-0" chips={items.map((item) => ({ id: item.id, label: t(`view.${item.id}`), href: item.href, active: item.id === current }))} />
  </div>;
}
