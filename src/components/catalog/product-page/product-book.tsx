/** Harvest-owned drawing (founder, 24 Dec 2026, "Product page"): the cover as a standing book. Without a picture, the calm landscape with the title. */
import { CalmCover, calmCoverVariant, type CalmCoverVariant } from "@/components/cards/calm-cover";
import { CoverImage } from "@/components/cards/cover-image";
import { CALM_COVERS, ON_PICTURE } from "@/lib/theme-registry";
import { cn } from "@/lib/utils";

const sizes = {
  phone: { box: "h-[226px] w-[170px]", text: "px-5 pt-5 text-xl" },
  small: { box: "h-44 w-[132px]", text: "px-5 pt-5 text-base" },
  /** The computer's top card. */ large: { box: "h-[344px] w-[258px]", text: "px-[30px] pt-[30px] text-[29px]" },
  /** A card in a row of others. */ fill: { box: "aspect-3/4 w-full", text: "px-4 pt-4 text-lg" },
};

export function ProductBook({ slug, title, cover, small, size = small ? "small" : "phone", variant }: { slug: string; title: string; cover: string | null; small?: boolean; size?: keyof typeof sizes; /** The landscape, where it is not the slug's own. */ variant?: CalmCoverVariant }) {
  const landscape = variant ?? calmCoverVariant(slug);
  return <div className={cn("relative mx-auto shrink-0 overflow-hidden rounded-[6px_12px_12px_6px] bg-muted shadow-soft", sizes[size].box)} data-product-book="">
    {cover ? <CoverImage seed={slug} src={cover} data-catalog-cover-image="" className="absolute inset-0 size-full object-cover" /> : <>
      <CalmCover seed={slug} variant={landscape} className="absolute inset-0" />
      {/* In the landscape's own darkest tone on its pale sky, the same in light and dark. */}
      <span aria-hidden="true" style={{ color: CALM_COVERS[landscape].land[3][1] }} className={cn("absolute inset-x-0 top-0 line-clamp-3 text-left leading-tight font-bold break-words", sizes[size].text)}>{title}</span>
    </>}
    <span aria-hidden="true" className="absolute inset-y-0 left-0 w-2.5 opacity-30" style={{ background: `linear-gradient(to right, ${ON_PICTURE.shade}, transparent)` }} />
  </div>;
}
