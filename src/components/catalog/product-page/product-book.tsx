/** Harvest-owned drawing (founder, 24 Dec 2026, "Product page"): the cover as a standing book. Without a picture, the calm landscape with the title. */
import { CalmCover, calmCoverVariant } from "@/components/cards/calm-cover";
import { CoverImage } from "@/components/cards/cover-image";
import { CALM_COVERS, ON_PICTURE } from "@/lib/theme-registry";
import { cn } from "@/lib/utils";

export function ProductBook({ slug, title, cover, small }: { slug: string; title: string; cover: string | null; small?: boolean }) {
  return <div className={cn("relative mx-auto shrink-0 overflow-hidden rounded-[6px_12px_12px_6px] bg-muted shadow-soft", small ? "h-44 w-[132px]" : "h-[226px] w-[170px]")} data-product-book="">
    {cover ? <CoverImage seed={slug} src={cover} data-catalog-cover-image="" className="absolute inset-0 size-full object-cover" /> : <>
      <CalmCover seed={slug} className="absolute inset-0" />
      {/* In the landscape's own darkest tone on its pale sky, the same in light and dark. */}
      <span aria-hidden="true" style={{ color: CALM_COVERS[calmCoverVariant(slug)].land[3][1] }} className={cn("absolute inset-x-0 top-0 line-clamp-3 text-left px-5 pt-5 leading-tight font-bold break-words", small ? "text-base" : "text-xl")}>{title}</span>
    </>}
    <span aria-hidden="true" className="absolute inset-y-0 left-0 w-2.5 opacity-30" style={{ background: `linear-gradient(to right, ${ON_PICTURE.shade}, transparent)` }} />
  </div>;
}
