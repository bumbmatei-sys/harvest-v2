/** Derived from Shadcn UI Kit item customer-reviews5 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Product landing page). Local changes: docs/ui-sources.md. */
import { useFormatter, useTranslations } from "next-intl";
import {
  StarIcon,
  CheckCircleIcon,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import type { LandingReview } from "@/lib/catalog-landing";
import { cn } from "@/lib/utils";
import { noPhoto } from "@/components/catalog/course-page/no-photo";
import { firstCharacter } from "@/lib/initials";

export function Stars({ value, className }: { value: number; className?: string }) {
  const t = useTranslations("CatalogLanding");
  return (
    <div
      className={cn("flex items-center gap-0.5", className)}
      role="img"
      aria-label={t("starsLabel", { value })}
    >
      {Array.from({ length: 5 }).map((_, i) => (
        <StarIcon
          key={i}
          aria-hidden="true"
          className={cn(
            "size-4",
            i < Math.round(value)
              ? "fill-[var(--hv-tile-orange)] text-[var(--hv-tile-orange)]"
              : "fill-muted text-muted-foreground/30",
          )}
        />
      ))}
    </div>
  );
}

/**
 * One public review: the reviewer's first name (initial avatar) with the date on the same row and the kit's rating badge under it (products/[id] reviews.tsx),
 * then the text and "Has this" (every reviewer has the item). No photos, titles, votes or menu.
 */
export function LandingReviewCard({ review, className, compact }: { review: LandingReview; className?: string; /** The course page's drawing: picture, name, five stars on the right and the text. */ compact?: boolean }) {
  const t = useTranslations("CatalogLanding.reviews"), l = useTranslations("CatalogLanding"), format = useFormatter();
  const name = review.name || t("learner");
  if (compact) return (
    <div className={cn("bg-card shadow-soft grid w-full gap-3 rounded-2xl p-4", className)} data-course-review="">
      <div className="flex items-center gap-3">
        <Avatar className="size-10" aria-hidden="true"><AvatarFallback className={noPhoto}>{firstCharacter(name).toUpperCase()}</AvatarFallback></Avatar>
        <p className="min-w-0 flex-1 truncate font-medium">{name}</p>
        <Stars value={review.rating} className="shrink-0" />
      </div>
      {review.body && <p className="text-sm leading-relaxed whitespace-pre-line break-words">{review.body}</p>}
    </div>
  );
  return (
    <div className={cn("bg-card shadow-soft grid w-full gap-4 rounded-2xl border p-5", className)}>
          <div className="flex items-start gap-4">
            <Avatar className="size-10" aria-hidden="true"><AvatarFallback>{firstCharacter(name).toUpperCase()}</AvatarFallback></Avatar>
            <div className="grid grow gap-1">
              <div className="flex items-center justify-between gap-2">
                <div className="font-medium">{name}</div>
                <time className="text-muted-foreground text-xs" dateTime={review.updatedAt}>{format.dateTime(new Date(review.updatedAt), { dateStyle: "medium" })}</time>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="outline" role="img" aria-label={l("starsLabel", { value: review.rating })}>
                  <div className="flex items-center gap-1" aria-hidden="true">
                    <StarIcon className="size-4 fill-[var(--hv-tile-orange)] stroke-[var(--hv-tile-orange)]" />
                    <div className="text-muted-foreground text-sm">{review.rating}</div>
                  </div>
                </Badge>
                <span className="text-success flex items-center gap-1 text-xs">
                  <CheckCircleIcon className="size-3.5" aria-hidden="true" />
                  {t("verified")}
                </span>
              </div>
            </div>
          </div>
          {review.body && <div className="text-muted-foreground text-sm leading-relaxed whitespace-pre-line break-words">{review.body}</div>}
    </div>
  );
}
