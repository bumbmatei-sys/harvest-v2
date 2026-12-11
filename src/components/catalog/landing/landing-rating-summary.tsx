/** Derived from Shadcn UI Kit item customer-reviews6 (premium), registry retrieved 2026-12-10, approved 2026-12-10 (Product landing page star breakdown). Local changes: docs/ui-sources.md. */
import { useFormatter, useTranslations } from "next-intl";
import { ratingBars, type PublicLanding } from "@/lib/catalog-landing";
import { Stars } from "./landing-review-card";

/**
 * The kit's summary row above the review cards: total reviews, the average with its stars, and one bar per star from 5 down to 1 with its count. The bars use
 * every visible review (the server's breakdown), not only the cards listed. Nothing renders before the first review.
 */
export function LandingRatingSummary({ rating }: { rating: PublicLanding["rating"] }) {
  const r = useTranslations("CatalogLanding.reviews"), format = useFormatter();
  if (rating.count === 0 || rating.average === null) return null;
  const average = rating.average.toFixed(1);
  return (
    <div className="bg-card grid grid-cols-1 gap-4 rounded-xl border p-4 sm:grid-cols-3 sm:gap-6 sm:p-6" data-slot="landing-rating-summary">
      <div className="space-y-1">
        <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
          {r("total")}
        </p>
        <div className="flex items-end gap-2">
          <span className="text-3xl font-bold tabular-nums">{format.number(rating.count)}</span>
        </div>
      </div>

      <div className="space-y-1">
        <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
          {r("average")}
        </p>
        <div className="flex items-end gap-2">
          <span className="text-3xl font-bold tabular-nums">{average}</span>
        </div>
        <Stars value={rating.average} />
      </div>

      <ul className="space-y-1.5" aria-label={r("breakdown")}>
        {ratingBars(rating.breakdown).map(({ stars, count, percent }) => (
          <li key={stars} className="flex items-center gap-2" data-stars={stars} data-count={count}>
            <span className="sr-only">{r("bar", { stars, count })}</span>
            <span className="text-muted-foreground w-3 shrink-0 text-right text-xs" aria-hidden="true">
              {stars}
            </span>
            <div className="bg-muted relative h-1.5 flex-1 overflow-hidden rounded-full" aria-hidden="true">
              <div
                className="bg-foreground absolute inset-y-0 left-0 rounded-full"
                style={{ width: `${percent}%` }}
              />
            </div>
            <span className="text-muted-foreground w-8 shrink-0 text-right text-xs tabular-nums" aria-hidden="true">
              {format.number(count)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
