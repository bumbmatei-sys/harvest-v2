"use client";
import { useTranslations } from "next-intl";
import { useAppBase } from "@/components/public-ministry/app-base";
import { MediaCard } from "@/components/cards/media-cards";
import { cn } from "@/lib/utils";
import { publicPath } from "@/lib/catalog";
import type { BioCatalogCard } from "@/lib/link-in-bio";

/** Products and courses on the page: the shared media card for each published, not hidden item. The card opens the item's public page, where enrolling and sign-in work as everywhere else. */
export function BioCatalog({ title, items, preview, onOpen }: { title: string; items: BioCatalogCard[]; preview: boolean; onOpen?: (event: React.MouseEvent) => void }) {
  const t = useTranslations("LinkInBio.public"), app = useAppBase();
  return <section aria-label={title || t("catalogLabel")} className="space-y-2.5" data-bio-catalog>
    {title && <h2 className="px-1 text-[15px] font-bold">{title}</h2>}
    {/* Two cards side by side; no prices on the page. */}
    <ul className={cn("grid gap-3", items.length > 1 && "grid-cols-2")}>{items.map((item) => <li key={item.id} className="min-w-0">
      <MediaCard seed={item.id} title={item.title} line={item.summary} level={3} compact={items.length > 1} link={{ href: `${app}${publicPath(item.kind, item.slug)}`, tabIndex: preview ? -1 : undefined, onClick: onOpen, "aria-label": t("viewFile", { title: item.title }) }} />
    </li>)}</ul>
  </section>;
}
