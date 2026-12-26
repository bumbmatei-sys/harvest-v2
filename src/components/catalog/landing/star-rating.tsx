/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/pages/products/[id]/star-rating.tsx. Harvest changes: docs/ui-sources.md. */
"use client";

import { StarIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

interface StarRatingProps {
  rating: number;
  onRatingChangeAction?: (rating: number) => void;
  maxStars?: number;
}

/** The review form's rating: five 44px star radios and the "n out of 5" line. */
export function StarRating({ rating, onRatingChangeAction, maxStars = 5 }: StarRatingProps) {
  const t = useTranslations("CatalogLanding.reviews");
  const handleStarClick = (index: number) => {
    if (onRatingChangeAction) {
      onRatingChangeAction(index);
    }
  };

  return (
    <div className="flex items-center gap-1">
      <div role="radiogroup" aria-label={t("rating")} className="flex items-center">
      {Array.from({ length: maxStars }).map((_, index) => (
        <button
          key={index}
          type="button"
          role="radio"
          aria-checked={rating === index + 1}
          onClick={() => handleStarClick(index + 1)}
          className="flex size-11 items-center justify-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          aria-label={t("ratingOption", { value: index + 1 })}>
          <StarIcon
            aria-hidden="true"
            className={cn(
              "size-8 cursor-pointer transition-colors",
              index < rating
                ? "fill-[var(--hv-tile-orange)] text-[var(--hv-tile-orange)]"
                : "fill-transparent text-muted-foreground/40 hover:text-muted-foreground"
            )}
          />
        </button>
      ))}
      </div>
      <span className="text-muted-foreground ml-2 text-sm" aria-live="polite">
        {rating > 0 ? t("ratingOf", { value: rating, max: maxStars }) : t("noRating")}
      </span>
    </div>
  );
}
