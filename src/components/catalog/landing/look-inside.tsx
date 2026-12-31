/** Harvest-owned, from the product page drawing (24 Dec 2026): the first pages of the product as pictures in a row that scrolls sideways. */
import { useTranslations } from "next-intl";
import { CoverImage } from "@/components/cards/cover-image";

export function LookInside({ slug, pages }: { slug: string; pages: number }) {
  const t = useTranslations("CatalogLanding");
  return <section aria-labelledby="landing-look-inside" className="min-w-0 space-y-3" data-look-inside="">
    <h2 id="landing-look-inside" className="text-lg font-bold">{t("lookInside")}</h2>
    <ul tabIndex={0} aria-label={t("lookInside")} className="-me-4 flex gap-3 overflow-x-auto rounded-s-xl pe-4 pb-2 sm:me-0 sm:rounded-xl sm:pe-0 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      {Array.from({ length: pages }, (_, index) => <li key={index} className="relative min-h-40 w-32 shrink-0 overflow-hidden rounded-xl bg-card shadow-soft lg:min-h-64 lg:w-52">
        <CoverImage seed={`${slug}-${index}`} src={`/api/catalog/${encodeURIComponent(slug)}/sample/${index + 1}`} alt={t("lookInsidePage", { page: index + 1 })} loading="lazy" className="block h-auto w-full" />
      </li>)}
    </ul>
  </section>;
}
