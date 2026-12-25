/** Harvest-owned composition of the founder-approved product page drawing (docs/design/reference/learning), in the course page's look: one tree for phone and
 * computer, two states (to get, and after getting it). It uses the course page's shared pieces; no kit code of its own. */
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Check, ChevronRight } from "lucide-react";
import { Stars } from "@/components/catalog/landing/landing-review-card";
import { card, PageSections } from "@/components/catalog/course-page/course-page";
import { initials, noPhoto } from "@/components/catalog/course-page/no-photo";
import { ScrollHeader } from "@/components/catalog/course-page/scroll-header";
import { CourseBackButton, CourseShareButton } from "@/components/catalog/course-page/share-button";
import { RichTextView } from "@/components/rich-text/rich-text-view";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import type { PublicLanding } from "@/lib/catalog-landing";
import { fileSizeFormat, publicCoverSrc } from "@/lib/catalog";
import type { DiscoverCard } from "@/server/discover/public";
import { GetProduct } from "./get-product";
import { OwnedFiles, OwnedMenu, OwnedReader, OwnedSave, ReadNow } from "./owned-files";
import { ProductBook } from "./product-book";

export type ProductPageProps = {
  slug: string; landing: PublicLanding; hasCover: boolean; more: DiscoverCard[]; link: string; backHref: string; reviewForm?: React.ReactNode;
  signedIn: boolean; signInHref: string;
  /** Type and size of each file, in order. */ facts: { mime: string; size: number }[];
  /** The person's files, once they have the product. */ owned: { id: string; name: string }[] | null;
  /** The first pages ("Look inside"), where the owner added them. */ lookInside?: React.ReactNode;
  /** Save, where the product is listed in Discover. */ save?: React.ReactNode;
};

const kindOf = (mime: string) => mime === "application/pdf" ? "pdf" : mime.startsWith("image/") ? "image" : "text";

export async function ProductPage({ slug, landing, hasCover, more, link, backHref, reviewForm, signedIn, signInHref, facts, owned, lookInside, save }: ProductPageProps) {
  const t = await getTranslations("ProductPage"), c = await getTranslations("CoursePage"), l = await getTranslations("CatalogLanding"), p = await getTranslations("CatalogPublic");
  const format = await getFormatter();
  const cover = hasCover ? publicCoverSrc(slug) : null, rating = landing.rating.average;
  const size = (bytes: number) => format.number(...fileSizeFormat(bytes));
  const total = facts.reduce((sum, file) => sum + file.size, 0);
  const ebook = facts.length > 0 && facts.every((file) => file.mime === "application/pdf");
  const by = t(ebook ? "ebookBy" : "by", { name: landing.host });
  const ministryHref = landing.author ? `/creators/${landing.author.tenantId}` : null;
  const ministryLink = "rounded-sm outline-none underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50";
  // Only facts that exist.
  const cards = [
    ...(facts.length === 1 ? [{ value: t("type", { mime: kindOf(facts[0].mime) }), label: size(facts[0].size) }]
      : facts.length > 1 ? [{ value: String(facts.length), label: t("files") }, { value: size(total), label: c("factTotal") }] : []),
    ...(rating !== null ? [{ value: rating.toFixed(1), label: l("meta.reviews", { count: landing.rating.count }) }] : []),
  ];
  const checks = [
    ...(facts.length === 1 ? [`${t("type", { mime: kindOf(facts[0].mime) })}, ${size(facts[0].size)}`] : facts.length > 1 ? [`${t("fileCount", { count: facts.length })}, ${size(total)}`] : []),
    t("checkReader"), t("checkOffline"), c("checkDevices"),
  ];
  const files = owned?.map((file, index) => ({ ...file, mime: facts[index]?.mime ?? null, size: facts[index]?.size ?? null })) ?? null;
  const action = files ? files[0] ? <ReadNow file={files[0]} /> : null : <GetProduct slug={slug} signedIn={signedIn} signInHref={signInHref} />;
  const intro = landing.subtitle || landing.summary;
  const ministry = <><Avatar aria-hidden="true" className="size-11"><AvatarFallback className={noPhoto}>{initials(landing.host)}</AvatarFallback></Avatar><span className="min-w-0 flex-1 truncate font-medium">{landing.host}</span></>;

  const page = <div className="min-w-0 pb-[calc(6.25rem+env(safe-area-inset-bottom))] lg:pb-0" data-slot="catalog-landing" data-product-page={files ? "owned" : "get"}>
    <ScrollHeader title={landing.title} back={c("back")} share={c("share")} shareTitle={t("shareTitle")} link={link} fallback={backHref} />
    {/* Phones: before getting it, the book stands on the header's grey band; after, the band is the title bar and the book is on the sheet. */}
    <div className={`relative bg-[var(--hv-header)] pt-[calc(0.75rem+env(safe-area-inset-top))] max-lg:-mx-4 max-lg:-mt-[calc(0.25rem+env(safe-area-inset-top))] lg:hidden ${files ? "pb-9" : "pb-12"}`}>
      {/* The shared header buttons' own shade in dark, so they stand off the band. */}
      <div className="relative z-10 flex items-center gap-3 px-4 dark:[--hv-segment:color-mix(in_srgb,var(--foreground)_9%,var(--hv-header))]">
        <CourseBackButton label={c("back")} fallback={backHref} />
        <p className="min-w-0 flex-1 truncate text-center font-semibold">{files ? landing.title : null}</p>
        {files ? <OwnedMenu title={landing.title} link={link} shareTitle={t("shareTitle")} /> : <CourseShareButton round link={link} title={t("shareTitle")} label={c("share")} />}
      </div>
      {!files && <div className="-mt-7"><ProductBook slug={slug} title={landing.title} cover={cover} /></div>}
    </div>
    <div className="relative z-10 grid min-w-0 gap-8 max-lg:-mx-4 max-lg:-mt-6 max-lg:rounded-t-3xl max-lg:bg-background max-lg:px-4 max-lg:pt-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-12 lg:pt-8">
      <div className="min-w-0 space-y-8">
        <header className="space-y-3">
          {/* The ministry's name is in the page's own header on a computer. */}
          <p className="hidden text-sm text-muted-foreground lg:block">{ebook ? t("ebook") : t("resource")}</p>
          {files && <div className="space-y-4 pb-1 text-center lg:hidden">
            <ProductBook small slug={slug} title={landing.title} cover={cover} />
            <div><p className="text-xl font-semibold" role="status">{t("inLibrary")}</p><p className="text-muted-foreground">{t("yours")}</p></div>
          </div>}
          <div className={files ? "max-lg:sr-only" : undefined}>
            <h1 className="text-2xl font-semibold tracking-tight text-balance break-words lg:text-4xl">{landing.title}</h1>
            {!files && <p className="text-muted-foreground lg:hidden" data-product-by="">{ministryHref ? <Link href={ministryHref} prefetch={false} className={`-my-2.5 inline-flex min-h-11 items-center ${ministryLink}`}>{by}</Link> : by}</p>}
          </div>
          {rating !== null && !files && <div className="hidden items-center gap-2 text-sm text-muted-foreground lg:flex"><Stars value={rating} />{l("meta.ratingLine", { average: rating.toFixed(1), count: landing.rating.count })}</div>}
          {!files && cards.length > 0 && <ul className="flex gap-3 lg:hidden" data-product-facts="">
            {cards.map((fact) => <li key={fact.label} className={`${card} min-w-0 flex-1 px-2 py-3 text-center`}><span className="block text-lg font-semibold tabular-nums">{fact.value}</span><span className="block text-xs text-muted-foreground">{fact.label}</span></li>)}
          </ul>}
          {!files && intro && <p className="leading-relaxed text-pretty">{intro}</p>}
        </header>
        {files && <OwnedFiles files={files} label={p("files")} />}
        {!files && landing.body && <section aria-label={t("about")} className="min-w-0"><RichTextView format="doc" doc={landing.body} className="min-h-0! text-base" /></section>}
        {!files && lookInside}
        {/* Only where there is a public page to go to: without one the row would just repeat the name. */}
        {files && ministryHref && <section aria-labelledby="product-ministry" className="space-y-2">
          <h2 id="product-ministry" className="text-sm font-semibold text-muted-foreground">{t("samePeople")}</h2>
          <Link href={ministryHref} prefetch={false} className={`${card} flex min-h-16 items-center gap-3 p-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50`} data-product-ministry="">
            {ministry}<ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </section>}
        <PageSections slug={slug} landing={landing} more={more} reviewForm={reviewForm} aboutPhoto teacher={{ heading: t("author"), line: landing.host }} quietReviews />
      </div>
      <aside className="hidden lg:block">
        <div className={`${card} sticky top-6 space-y-4 p-5`} data-product-card="">
          <ProductBook slug={slug} title={landing.title} cover={cover} />
          <p className="text-2xl font-semibold">{files ? t("inLibrary") : c("free")}</p>
          <ul className="space-y-2">{checks.map((item) => <li key={item} className="flex items-start gap-2 text-sm"><Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />{item}</li>)}</ul>
          {action}
          {files && <OwnedSave />}
          <div className={save ? "grid grid-cols-2 gap-3" : ""}>
            <CourseShareButton link={link} title={t("shareTitle")} label={c("share")} />
            {save}
          </div>
        </div>
      </aside>
    </div>
    {action && <div className="fixed inset-x-0 bottom-0 z-30 bg-background/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden" data-product-footer="">{action}</div>}
  </div>;
  return files ? <OwnedReader slug={slug} title={landing.title} files={files}>{page}</OwnedReader> : page;
}
