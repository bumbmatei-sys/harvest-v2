/** Derived from Shadcn UI Kit item product-details1 (premium), approved 2026-11-27, with the pill tabs of product-list5 (premium, approved 2026-11-27) through ChipRow, list-block16 (premium, approved 2026-12-03) rows, faq7 (premium, approved 2026-11-27) and the review pieces customer-reviews5/6; layout from the founder's harvest-mobile prototype product page (approved for FA-5 on 11 Dec 2026). Local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckCircle2, ChevronRight } from "lucide-react";
import type { CatalogKind } from "@/lib/catalog";
import type { LandingReview, PublicLanding } from "@/lib/catalog-landing";
import { ChipRow } from "@/components/discover/discover-chips";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CatalogCover } from "./catalog-cover";
import { LookInside } from "./landing/look-inside";
import { LandingRatingSummary } from "./landing/landing-rating-summary";
import { LandingReviewCard, Stars } from "./landing/landing-review-card";

type Tab = "overview" | "included" | "reviews";
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
const pageSize = 6;

export type PhoneProductData = {
  kind: CatalogKind; slug: string; title: string; intro: string; host: string; creatorHref: string | null; /** The chosen author, shown instead of the ministry. */ author?: { name: string; line: string | null; photoSrc: string | null } | null; coverSrc: string | null;
  /** Null for someone who already has it. */ price: string | null; included: string[]; stats: string[];
  faq: PublicLanding["faq"]; reviews: LandingReview[]; rating: PublicLanding["rating"]; /** "Look inside" pictures, if the owner added them. */ samplePages?: number;
};

/**
 * A course or download on a phone (prototype personal product page, FA-5): a full-screen detail with the round back button and "Discover" as its title, the cover,
 * the type, the title, the creator row, the price, pill tabs (Overview, Included when the owner listed anything, Reviews when there are reviews or the viewer can write
 * one) and a sticky footer with the price and the page's existing access step (`action`: free enrol or get, sign in, continue, or the turned-off checkout). No dock.
 */
export function PhoneProductPage({ data, body, files, action, lead, reviewForm }: { data: PhoneProductData; /** The owner's long text (rendered on the server). */ body?: React.ReactNode;
  /** A download the viewer has: its files. */ files?: React.ReactNode; action: React.ReactNode;
  /** The footer's left side when it is not the price (a course the viewer has: their progress). */ lead?: React.ReactNode; reviewForm?: React.ReactNode }) {
  const t = useTranslations("CatalogPhone"), l = useTranslations("CatalogLanding"), router = useRouter();
  const tabs: { id: Tab; label: string }[] = [{ id: "overview", label: t("overview") },
    ...(data.included.length ? [{ id: "included" as const, label: t("included") }] : []),
    ...(data.reviews.length || reviewForm ? [{ id: "reviews" as const, label: t("reviews") }] : [])];
  const [tab, setTab] = useState<Tab>("overview"), [shown, setShown] = useState(pageSize);
  const back = () => (window.history.length > 1 ? router.back() : router.push("/discover"));
  const who = data.author?.name ?? data.host;
  const creator = <>
    <Avatar aria-hidden="true" className="size-8">{data.author?.photoSrc && <AvatarImage src={data.author.photoSrc} alt="" />}<AvatarFallback>{initials(who)}</AvatarFallback></Avatar>
    <span className="min-w-0"><span className="block truncate text-sm">{who}</span>{data.author?.line && <span className="block truncate text-xs text-muted-foreground">{data.author.line}</span>}</span>
  </>;

  return <div className="-mx-4 -mt-[calc(0.25rem+env(safe-area-inset-top))] pb-[calc(6rem+env(safe-area-inset-bottom))]" data-catalog-phone="">
    <div className="phone-header-curve phone-header-pin"><PhoneDetailHeader title={t("title")} backLabel={t("back")} onBack={back} /></div>
    <div className="space-y-5 px-4 pt-2">
      <div className="relative aspect-[12/5] overflow-hidden rounded-2xl bg-muted" data-catalog-phone-cover="">
        <CatalogCover src={data.coverSrc} kind={data.kind} seed={data.slug} className="absolute inset-0 size-full" />
      </div>
      <div className="space-y-3">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t(`kinds.${data.kind}`)}</p>
        <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance break-words">{data.title}</h1>
        {data.creatorHref
          ? <Link href={data.creatorHref} prefetch={false} className="flex min-h-11 w-fit max-w-full items-center gap-2.5 rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-catalog-phone-creator="">
            {creator}<ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /></Link>
          : <p className="flex min-w-0 items-center gap-2.5" data-catalog-phone-creator="">{creator}</p>}
        {data.rating.average !== null && <div className="flex items-center gap-2 text-xs text-muted-foreground"><Stars value={data.rating.average} />
          <span>{l("meta.ratingLine", { average: data.rating.average.toFixed(1), count: data.rating.count })}</span></div>}
        {data.price && <p className="flex flex-wrap items-baseline gap-x-2" data-catalog-phone-price="">
          <span className="text-xl font-semibold tabular-nums">{data.price}</span>
        </p>}
      </div>

      {tabs.length > 1 && <ChipRow label={t("tabsLabel")} labelHidden chips={tabs.map((entry) => ({ id: entry.id, label: entry.label, active: tab === entry.id, onSelect: () => setTab(entry.id) }))} />}

      {tab === "overview" && <div className="space-y-6" data-catalog-phone-tab="overview">
        {data.intro && <p className="leading-relaxed text-pretty">{data.intro}</p>}
        {files}
        {body}
        {(data.samplePages ?? 0) > 0 && <LookInside slug={data.slug} pages={data.samplePages!} />}
        {data.stats.length > 0 && <p className="text-sm text-muted-foreground">{data.stats.join(" · ")}</p>}
        {data.included.length > 0 && <section aria-labelledby="catalog-phone-inside" className="space-y-3">
          <h2 id="catalog-phone-inside" className="text-base font-medium">{t("inside")}</h2>
          <Included items={data.included.slice(0, 3)} />
        </section>}
        {data.faq.length > 0 && <section aria-labelledby="catalog-phone-faq" className="space-y-1">
          <h2 id="catalog-phone-faq" className="text-base font-medium">{l("faq.title")}</h2>
          <Accordion type="single" collapsible>
            {data.faq.map((entry, index) => <AccordionItem key={index} value={`q-${index}`}>
              <AccordionTrigger className="min-h-11 items-center py-3 text-sm hover:no-underline">{entry.question}</AccordionTrigger>
              <AccordionContent><p className="text-sm whitespace-pre-line text-muted-foreground">{entry.answer}</p></AccordionContent>
            </AccordionItem>)}
          </Accordion>
        </section>}
      </div>}
      {tab === "included" && <div data-catalog-phone-tab="included"><Included items={data.included} /></div>}
      {tab === "reviews" && <div className="space-y-4" data-catalog-phone-tab="reviews">
        <div className="empty:hidden"><LandingRatingSummary rating={data.rating} /></div>
        {data.reviews.length === 0 ? <p className="text-sm text-muted-foreground">{l("reviews.empty")}</p>
          : <div className="space-y-3">{data.reviews.slice(0, shown).map((review, index) => <LandingReviewCard key={index} review={review} />)}</div>}
        {data.reviews.length > shown && <Button type="button" variant="outline" className="min-h-11 w-full rounded-full" onClick={() => setShown((count) => count + pageSize)}>{l("reviews.loadMore")}</Button>}
        {reviewForm}
      </div>}
    </div>

    {action && <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden" data-catalog-phone-footer="">
      <div className="flex items-center gap-4">
        {(lead || data.price) && <div className="min-w-0 shrink-0 basis-[38%]" data-catalog-phone-lead="">{lead ?? <>
          <p className="truncate text-lg leading-tight font-semibold tabular-nums">{data.price}</p>
        </>}</div>}
        <div className="min-w-0 flex-1 [&_[data-slot=button]]:rounded-full">{action}</div>
      </div>
    </div>}
  </div>;
}

/** "What's inside" (prototype `pa-feature-list`): one row per item the owner listed, with a check. */
function Included({ items }: { items: string[] }) {
  return <ul className="space-y-3">
    {items.map((item, index) => <li key={index} className="flex items-start gap-3 text-sm">
      <CheckCircle2 aria-hidden="true" className="mt-0.5 size-[18px] shrink-0 text-muted-foreground" /><span className="min-w-0 break-words">{item}</span>
    </li>)}
  </ul>;
}
