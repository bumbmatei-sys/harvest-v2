/** Harvest-owned composition of the founder-approved drawing "Product page on the computer" (25 Dec 2026): the top card, the file cards and "More from". Computer widths only; the phone page is its own. */
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CalmCover, calmCoverVariant, type CalmCoverVariant } from "@/components/cards/calm-cover";
import { initials, noPhoto } from "@/components/catalog/course-page/no-photo";
import { card } from "@/components/catalog/course-page/course-page";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { publicPath } from "@/lib/catalog";
import { CALM_COVERS } from "@/lib/theme-registry";
import { cn } from "@/lib/utils";
import { landingFiles } from "@/server/catalog-landing";
import type { DiscoverCard } from "@/server/discover/public";
import { ProductBook } from "./product-book";

/** The landscape behind the book is never the book's own. */
const otherLandscape = (slug: string) => nextCover(calmCoverVariant(slug));
function nextCover(variant: CalmCoverVariant) {
  const all = Object.keys(CALM_COVERS) as CalmCoverVariant[];
  return all[(all.indexOf(variant) + 1) % all.length];
}

export async function ProductHero({ slug, title, cover, kind, owned, ministry, ministryHref, intro, facts, actions }: {
  slug: string; title: string; cover: string | null; /** "Ebook" or "Resource". */ kind: string; owned: boolean;
  ministry: string; ministryHref: string | null; intro: string; facts: { value: string; label: string }[]; actions: React.ReactNode;
}) {
  const t = await getTranslations("ProductPage");
  const by = <><Avatar aria-hidden="true" className="size-8"><AvatarFallback className={cn(noPhoto, "text-xs")}>{initials(ministry)}</AvatarFallback></Avatar><span className="min-w-0 truncate">{ministry}</span></>;
  return <div className="hidden overflow-hidden rounded-[28px] bg-card shadow-soft lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:grid-cols-[500px_minmax(0,1fr)]" data-product-card="">
    <div className="relative grid min-h-[452px] place-items-center p-8">
      <CalmCover seed={slug} variant={otherLandscape(slug)} className="absolute inset-0 dark:brightness-[.62] dark:saturate-90" />
      <div className="relative"><ProductBook size="large" slug={slug} title={title} cover={cover} /></div>
    </div>
    <div className="flex min-w-0 flex-col items-start justify-center gap-4 p-8 xl:p-12">
      {owned ? <p role="status" className="rounded-full bg-success/10 px-3.5 py-1.5 text-sm font-semibold text-success">{t("inLibrary")}</p> : <p className="font-medium text-muted-foreground">{kind}</p>}
      {/* A long title takes two lines, then is set smaller. */}
      <h1 className={cn("font-bold tracking-tight text-balance break-words", title.length > 76 ? "text-2xl" : title.length > 38 ? "text-4xl" : "text-[46px] leading-[1.1]")}>{title}</h1>
      {ministryHref ? <Link href={ministryHref} prefetch={false} className="flex min-h-11 max-w-full items-center gap-2.5 rounded-full font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{by}</Link>
        : <p className="flex max-w-full items-center gap-2.5 font-medium">{by}</p>}
      {intro && <p className="max-w-[56ch] text-[17px] leading-relaxed text-pretty">{intro}</p>}
      {facts.length > 0 && <ul className="flex flex-wrap gap-x-9 gap-y-3" data-product-hero-facts="">
        {facts.map((fact) => <li key={fact.label}><span className="block text-[23px] font-semibold tracking-tight tabular-nums">{fact.value}</span><span className="block text-sm text-muted-foreground">{fact.label}</span></li>)}
      </ul>}
      <div className="mt-3 flex flex-wrap items-center gap-3">{actions}</div>
    </div>
  </div>;
}

/** Up to four others of the same ministry, then the ministry's card, with a button where it has a public page. */
export async function ProductMore({ ministry, ministryHref, more }: { ministry: string; ministryHref: string | null; more: DiscoverCard[] }) {
  const t = await getTranslations("ProductPage");
  const others = more.slice(0, 4);
  const files = await Promise.all(others.map((entry) => entry.type === "product" ? landingFiles(getDb(), entry.slug) : []));
  // Pages where every file has a count, else how many files.
  const freeLine = (list: { pages: number | null }[]) => list.every((file) => file.pages)
    ? t("morePages", { count: list.reduce((sum, file) => sum + (file.pages ?? 0), 0) }) : t("moreFiles", { count: list.length });
  // Two books side by side never share a landscape.
  const covers = others.reduce<CalmCoverVariant[]>((chosen, entry) => {
    const own = calmCoverVariant(entry.slug);
    return [...chosen, own === chosen.at(-1) ? nextCover(own) : own];
  }, []);
  return <section aria-label={t("moreFrom", { name: ministry })} className="hidden space-y-3.5 lg:block" data-product-more-from="">
    {others.length > 0 && <h2 className="px-0.5 text-[21px] font-semibold tracking-tight">{t("moreFrom", { name: ministry })}</h2>}
    <div className="grid grid-cols-6 items-start gap-6">
      {others.map((entry, index) => <Link key={entry.id} href={entry.type === "community" ? `/communities/${entry.slug}` : publicPath(entry.type === "course" ? "course" : "download", entry.slug)} prefetch={false}
        className="min-w-0 rounded-2xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <ProductBook size="fill" variant={covers[index]} slug={entry.slug} title={entry.name} cover={entry.coverUrl ?? null} />
        <span className="mt-3 block truncate text-[15px] font-semibold">{entry.name}</span>
        <span className="block truncate text-sm text-muted-foreground">{entry.free && files[index].length ? freeLine(files[index]) : t("moreKind", { kind: entry.type, free: entry.free ? "yes" : "no" })}</span>
      </Link>)}
      <div className={`${card} col-span-2 flex h-62 min-w-0 flex-col items-center justify-center p-4 text-center`} data-product-ministry="">
        <Avatar aria-hidden="true" className="size-17"><AvatarFallback className={cn(noPhoto, "text-[22px]")}>{initials(ministry)}</AvatarFallback></Avatar>
        <p className="mt-3 max-w-full truncate text-[19px] font-semibold">{ministry}</p>
        {ministryHref && <Button asChild variant="secondary" data-round="" className="mt-4 min-h-11 rounded-full px-6"><Link href={ministryHref} prefetch={false}>{t("seePage")}</Link></Button>}
      </div>
    </div>
  </section>;
}
