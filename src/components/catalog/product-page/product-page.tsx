/** Harvest-owned composition of the founder-approved product page drawing (docs/design/reference/learning), in the course page's look: one tree for phone and
 * computer, two states (to get, and after getting it). It uses the course page's shared pieces; no kit code of its own. */
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ChevronRight } from "lucide-react";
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
import { OwnedCards, OwnedFiles, OwnedMenu, OwnedReader, OwnedSave, ReadNow } from "./owned-files";
import { fileCard, FileFace, fileKind, fileTitle } from "./file-card";
import { ProductHero, ProductMore } from "./product-desktop";
import { ProductBook } from "./product-book";

export type ProductPageProps = {
  slug: string; landing: PublicLanding; hasCover: boolean; more: DiscoverCard[]; link: string; backHref: string; reviewForm?: React.ReactNode;
  signedIn: boolean; signInHref: string;
  /** Each file, in order: type, size, and for a visitor its name and page count. */ facts: { mime: string; size: number; name?: string | null; title?: string | null; pages?: number | null }[];
  /** The person's files, once they have the product. */ owned: { id: string; name: string; title?: string }[] | null;
  /** The first pages ("Look inside"), where the owner added them. */ lookInside?: React.ReactNode;
  /** Save, where the product is listed in Discover. */ save?: React.ReactNode;
  /** The ministry's public page, where it has one. */ ministryHref: string | null;
};

export async function ProductPage({ slug, landing, hasCover, more, link, backHref, reviewForm, signedIn, signInHref, facts, owned, lookInside, save, ministryHref }: ProductPageProps) {
  const t = await getTranslations("ProductPage"), c = await getTranslations("CoursePage"), l = await getTranslations("CatalogLanding"), p = await getTranslations("CatalogPublic");
  const format = await getFormatter();
  const cover = hasCover ? publicCoverSrc(slug) : null, rating = landing.rating.average;
  const size = (bytes: number) => format.number(...fileSizeFormat(bytes));
  const total = facts.reduce((sum, file) => sum + file.size, 0);
  const ebook = facts.length > 0 && facts.every((file) => file.mime === "application/pdf");
  const by = t(ebook ? "ebookBy" : "by", { name: landing.host });
  const ministryLink = "rounded-sm outline-none underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50";
  // Only facts that exist.
  const cards = [
    ...(facts.length === 1 ? [{ value: t("type", { mime: fileKind(facts[0].mime) }), label: size(facts[0].size) }]
      : facts.length > 1 ? [{ value: String(facts.length), label: t("files") }, { value: size(total), label: c("factTotal") }] : []),
    ...(rating !== null ? [{ value: rating.toFixed(1), label: l("meta.reviews", { count: landing.rating.count }) }] : []),
  ];
  // Pages only when every file has a count; without one the size is shown.
  const pages = facts.length && facts.every((file) => file.pages) ? facts.reduce((sum, file) => sum + (file.pages ?? 0), 0) : null;
  const heroFacts = [
    ...(facts.length > 1 ? [{ value: String(facts.length), label: t("files") }, pages ? { value: String(pages), label: t("pagesWord") } : { value: size(total), label: c("factTotal") }]
      : facts.length === 1 ? [pages ? { value: String(pages), label: t("pagesWord") } : { value: t("type", { mime: fileKind(facts[0].mime) }), label: size(facts[0].size) }] : []),
    ...(rating !== null ? [{ value: rating.toFixed(1), label: l("meta.reviews", { count: landing.rating.count }) }] : []),
  ];
  const files = owned?.map((file, index) => ({ ...file, mime: facts[index]?.mime ?? null, size: facts[index]?.size ?? null, pages: facts[index]?.pages ?? null })) ?? null;
  const action = files ? files[0] ? <ReadNow file={files[0]} /> : null : <GetProduct slug={slug} signedIn={signedIn} signInHref={signInHref} />;
  const intro = landing.subtitle || landing.summary;
  const ministry = <><Avatar aria-hidden="true" className="size-11"><AvatarFallback className={noPhoto}>{initials(landing.host)}</AvatarFallback></Avatar><span className="min-w-0 flex-1 truncate font-medium">{landing.host}</span></>;

  const between = Boolean(landing.body || lookInside || reviewForm || landing.reviews.length || landing.faq.length || landing.included.length || landing.shownAuthor
    || landing.about.heading || landing.about.body || landing.about.photo || landing.cta.quote);
  // With only the "Write a review" row between the files and "More from", it is one card of a file card's width, height and tile.
  const rowOnly = !(landing.body || lookInside || landing.reviews.length || landing.faq.length || landing.included.length || landing.shownAuthor || landing.about.heading || landing.about.body || landing.about.photo || landing.cta.quote);
  const reviewCard = "lg:[&_[data-review-row]]:min-h-20 lg:[&_[data-review-row]]:w-[calc((100%-2.25rem)/3)] lg:[&_[data-review-row]]:gap-3.5 lg:[&_[data-review-row]]:rounded-[20px] lg:[&_[data-review-row]]:p-4 lg:[&_[data-review-row]>span:first-child]:size-12 lg:[&_[data-review-row]>span:first-child]:rounded-[14px]";
  const page = <div className="min-w-0 pb-[calc(6.25rem+env(safe-area-inset-bottom))] lg:pb-0" data-slot="catalog-landing" data-product-page={files ? "owned" : "get"}>
    <ScrollHeader title={landing.title} back={c("back")} share={c("share")} shareTitle={t("shareTitle")} link={link} fallback={backHref} />
    {/* Phones: before getting it, the book stands on the header's grey band; after, the band is the title bar and the book is on the sheet. */}
    <div className={`relative bg-[var(--hv-header)] pt-[calc(0.75rem+env(safe-area-inset-top))] max-lg:-mx-4 max-lg:-mt-[calc(0.25rem+env(safe-area-inset-top))] lg:hidden ${files ? "pb-9" : "pb-12"}`}>
      {/* The shared header buttons' own shade in dark, so they stand off the band. */}
      <div className="relative z-10 flex items-center gap-3 px-4 dark:[--hv-segment:color-mix(in_srgb,var(--foreground)_9%,var(--hv-header))]" data-cover-bar="">
        <CourseBackButton label={c("back")} fallback={backHref} />
        <p className="min-w-0 flex-1 truncate text-center font-semibold">{files ? landing.title : null}</p>
        {files ? <OwnedMenu title={landing.title} link={link} shareTitle={t("shareTitle")} /> : <CourseShareButton round link={link} title={t("shareTitle")} label={c("share")} />}
      </div>
      {!files && <div className="-mt-7"><ProductBook slug={slug} title={landing.title} cover={cover} /></div>}
    </div>
    <div className="relative z-10 grid min-w-0 gap-8 max-lg:-mx-4 max-lg:-mt-6 max-lg:rounded-t-3xl max-lg:bg-background max-lg:px-4 max-lg:pt-5 lg:mx-auto lg:max-w-[1240px] lg:pt-6">
      <ProductHero slug={slug} title={landing.title} cover={cover} kind={ebook ? t("ebook") : t("resource")} owned={Boolean(files)} ministry={landing.host} ministryHref={ministryHref} intro={intro ?? ""} facts={heroFacts}
        actions={files ? <>
          {files[0] && <div className="w-[230px]"><ReadNow file={files[0]} /></div>}
          <OwnedSave />
          {/* The ground and edge of "Save offline" beside it, so the circle shows in dark too. */}
          <div className="[&>button]:border dark:[&>button]:border-input dark:[&>button]:bg-input/30"><CourseShareButton round link={link} title={t("shareTitle")} label={c("share")} /></div>
        </> : <>
          <div className="min-w-[230px] [&_a]:px-8 [&_button]:px-8"><GetProduct slug={slug} signedIn={signedIn} signInHref={signInHref} /></div>
          {/* The shared buttons fill their place; here each is as wide as its words. */}
          <div className="[&>button]:min-h-13 [&>button]:w-auto [&>button]:px-6"><CourseShareButton link={link} title={t("shareTitle")} label={c("share")} /></div>
          {save && <div className="w-36 [&_button]:min-h-13 [&_a]:min-h-13">{save}</div>}
        </>} />
      {(files ?? facts).length > 0 && <section aria-labelledby="product-files" className={files ? "hidden space-y-3.5 md:max-lg:hidden lg:block" : "hidden space-y-3.5 lg:block"} data-product-inside="">
        <h2 id="product-files" className="px-0.5 text-[21px] font-semibold tracking-tight">{files ? t("yourFiles") : t("inside")}</h2>
        {files ? <OwnedCards files={files} label={t("yourFiles")} /> : <ul className="grid gap-4.5 lg:grid-cols-3">
          {facts.map((file, index) => {
            const name = file.name ? fileTitle(file.name, landing.title, facts.length, file.title) : t("type", { mime: fileKind(file.mime) });
            return <li key={index} className={`${fileCard} min-w-0`} data-file-card=""><FileFace index={index} mime={file.mime} name={name} line={[t("type", { mime: fileKind(file.mime) }), file.pages ? t("pages", { count: file.pages }) : size(file.size)].join(", ")} /></li>;
          })}
        </ul>}
      </section>}
      {/* With nothing between the files and "More from" on a computer, no room is held for it. */}
      <div className={`flex min-w-0 flex-col gap-8 ${rowOnly ? reviewCard : "lg:max-w-3xl"} ${between ? "" : "lg:hidden"}`}>
        <header className="space-y-3 lg:hidden">
          {files && <div className="space-y-4 pb-1 text-center lg:hidden">
            <ProductBook small slug={slug} title={landing.title} cover={cover} />
            <div><p className="text-xl font-semibold" role="status">{t("inLibrary")}</p><p className="text-muted-foreground">{t("yours")}</p></div>
          </div>}
          <div className={files ? "max-lg:sr-only" : undefined}>
            <h1 className="text-2xl font-semibold tracking-tight text-balance break-words">{landing.title}</h1>
            {!files && <p className="text-muted-foreground lg:hidden" data-product-by="">{ministryHref ? <Link href={ministryHref} prefetch={false} className={`-my-2.5 inline-flex min-h-11 items-center ${ministryLink}`}>{by}</Link> : by}</p>}
          </div>
          {!files && cards.length > 0 && <ul className="flex gap-3" data-product-facts="">
            {cards.map((fact) => <li key={fact.label} className={`${card} min-w-0 flex-1 px-2 py-3 text-center`}><span className="block text-lg font-semibold tabular-nums">{fact.value}</span><span className="block text-xs text-muted-foreground">{fact.label}</span></li>)}
          </ul>}
          {!files && intro && <p className="leading-relaxed text-pretty">{intro}</p>}
        </header>
        {files && <div className="lg:hidden"><OwnedFiles files={files} label={p("files")} /></div>}
        {/* On a computer the longer text and the first pages stay after getting it too; the phone page shows the files instead. */}
        {landing.body && <section aria-label={t("about")} className={files ? "min-w-0 max-lg:hidden" : "min-w-0"}><RichTextView format="doc" doc={landing.body} className="min-h-0! text-base" /></section>}
        {lookInside && <div className={files ? "max-lg:hidden lg:order-first" : "lg:order-first"}>{lookInside}</div>}
        {files && <section aria-labelledby="product-ministry" className="space-y-2 lg:hidden">
          <h2 id="product-ministry" className="text-sm font-semibold text-muted-foreground">{t("samePeople")}</h2>
          {ministryHref ? <Link href={ministryHref} prefetch={false} className={`${card} flex min-h-16 items-center gap-3 p-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50`} data-product-ministry="">
            {ministry}<ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </Link> : <div className={`${card} flex min-h-16 items-center gap-3 p-4`} data-product-ministry="">{ministry}</div>}
        </section>}
        <PageSections slug={slug} landing={landing} more={more} reviewForm={reviewForm} aboutPhoto teacher={{ heading: t("author"), line: landing.host }} quietReviews moreClassName="lg:hidden" />
      </div>
      <ProductMore ministry={landing.host} ministryHref={ministryHref} more={more} />
    </div>
    {action && <div className="fixed inset-x-0 bottom-0 z-30 bg-background/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden" data-product-footer="">{action}</div>}
  </div>;
  return files ? <OwnedReader slug={slug} title={landing.title} files={files}>{page}</OwnedReader> : page;
}
