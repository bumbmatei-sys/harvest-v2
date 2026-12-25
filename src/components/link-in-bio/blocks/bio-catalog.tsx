"use client";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { useAppBase } from "@/components/public-ministry/app-base";
import { MediaCard } from "@/components/cards/media-cards";
import { cn } from "@/lib/utils";
import { publicCoverSrc, publicPath } from "@/lib/catalog";
import type { BioCatalogCard } from "@/lib/link-in-bio";

/** "4 lessons · Free" (drawings of 24 Dec). A price is never shown here; a block saved earlier keeps its summary line. */
export function useCourseLine() {
  const t = useTranslations("LinkInBio.public");
  return (item: BioCatalogCard) => item.count === undefined ? item.summary
    : [item.count > 0 ? t(item.kind === "course" ? "lessons" : "files", { count: item.count }) : "", item.free ? t("free") : ""].filter(Boolean).join(" · ") || item.summary;
}

/** Courses and products on the page: the shared media card for each published item a visitor can open. The card opens the item's public page, where enrolling and sign-in work as everywhere else. */
export function BioCatalog({ title, items, preview, onOpen, handle, seeAll = false, headingLevel = 2 }: {
  title: string; items: BioCatalogCard[]; preview: boolean; onOpen?: (event: React.MouseEvent) => void; handle: string; seeAll?: boolean; headingLevel?: 1 | 2;
}) {
  const t = useTranslations("LinkInBio.public"), line = useCourseLine(), app = useAppBase();
  const stop = preview ? (event: React.MouseEvent) => event.preventDefault() : undefined;
  // An odd number would leave a hole beside the last card: the first is wide instead (not for a block saved earlier, which stays as it was).
  const lead = items.length > 1 && items.length % 2 === 1 && items[0].count !== undefined;
  return <section aria-label={title || t("catalogLabel")} className="space-y-2.5" data-bio-catalog>
    {(title || seeAll) && <div className="flex items-center justify-between gap-3 px-1">
      {title ? <h2 className="min-w-0 truncate text-[15px] font-bold">{title}</h2> : <span />}
      {seeAll && <a href={`/@${encodeURIComponent(handle)}/courses`} onClick={stop} tabIndex={preview ? -1 : undefined} data-bio-see-all=""
        className="-my-3 inline-flex min-h-11 items-center gap-1 rounded-md text-[13px] font-semibold text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{t("seeAll")}<ChevronRight className="size-4" aria-hidden="true" /></a>}
    </div>}
    {/* Two cards side by side; no prices on the page. */}
    <ul className={cn("grid gap-3", items.length > 1 && "grid-cols-2")}>{items.map((item, at) => <li key={item.id} className={cn("min-w-0", lead && at === 0 && "col-span-2")}>
      <MediaCard seed={item.id} picture={item.cover ? `${app}${publicCoverSrc(item.slug)}` : null} title={item.title} line={line(item)} level={headingLevel === 1 ? 2 : 3} compact={items.length > 1 && !(lead && at === 0)} link={{ href: `${app}${publicPath(item.kind, item.slug)}`, tabIndex: preview ? -1 : undefined, onClick: onOpen, "aria-label": t("viewFile", { title: item.title }) }} />
    </li>)}</ul>
  </section>;
}
