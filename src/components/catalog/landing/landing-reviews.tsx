/** Derived from Shadcn UI Kit item testimonial11 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Product landing page). Local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { LandingReview, PublicLanding } from "@/lib/catalog-landing";
import { LandingRatingSummary } from "./landing-rating-summary";
import { LandingReviewCard } from "./landing-review-card";

/** The reviews section: header, the rating summary with the star bars (customer-reviews6), then the review cards (customer-reviews5) in the kit's two-column grid, six at first with the products/[id]
 * list's Load more button for the rest, and the caller's review form. */
const page = 6;
export function LandingReviews({ reviews, rating, form, compact }: { reviews: LandingReview[]; rating: PublicLanding["rating"]; form?: React.ReactNode; /** The course page: a plain heading and one column. */ compact?: boolean }) {
  const r = useTranslations("CatalogLanding.reviews");
  const [shown, setShown] = useState(page);
  return (
    <section className="w-full" aria-labelledby="landing-reviews" id="reviews">
      <div>
        <header className={compact ? "mb-3" : "mb-10 space-y-3"}>
          {!compact && <Badge variant="outline">
            <span className="bg-primary size-2 rounded-full" aria-hidden />
            {r("badge")}
          </Badge>}
          <h2 id="landing-reviews" className={compact ? "text-lg font-semibold tracking-tight" : "text-3xl leading-tight font-bold md:text-4xl"}>
            {r("title")}
          </h2>
        </header>
        {!compact && <div className="mb-6 empty:hidden"><LandingRatingSummary rating={rating} /></div>}

        {reviews.length === 0 ? <p className="text-muted-foreground">{r("empty")}</p> : <div className={compact ? "grid gap-3" : "grid gap-4 md:grid-cols-2"}>
          {reviews.slice(0, shown).map((review, i) => (
            <LandingReviewCard key={i} review={review} compact={compact} />
          ))}
        </div>}
        {reviews.length > shown && <div className="mt-4 text-center">
          <Button variant="outline" className="min-h-11" onClick={() => setShown((count) => count + page)}>{r("loadMore")}</Button>
        </div>}
        {form && <div className="mt-6">{form}</div>}
      </div>
    </section>
  );
}
