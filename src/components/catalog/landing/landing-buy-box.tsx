/** Derived from Shadcn UI Kit item pricing17 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Product landing page). Local changes: docs/ui-sources.md. */
import { useTranslations } from "next-intl";
import { CheckIcon } from "lucide-react";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import type { LandingReview } from "@/lib/catalog-landing";
import { Stars } from "./landing-review-card";

function FeatureList({ features }: { features: string[] }) {
  return (
    <ol className="space-y-3">
      {features.map((feature, index) => (
        <li
          key={index}
          className="flex items-start gap-2 text-sm"
        >
          <CheckIcon aria-hidden="true" className="text-primary mt-0.5 size-4 shrink-0" />
          <span className="text-muted-foreground">
            <span className="text-foreground font-medium">
              {String(index + 1).padStart(2, "0")}
            </span>{" "}
            {feature}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * The buy box: the price line ("Free", or "Not open yet" while selling is closed; no amount, sale or buy button; none for someone who has it), the free enrol or get step (`action`,
 * null where there is nothing to do), one featured review, the numbered "What's included" list and "By". It stays in view beside the text on wide screens.
 */
export function LandingBuyBox({ title, price, action, featured, included, host }: {
  title: string; price: string | null; action: React.ReactNode; featured: LandingReview | null; included: string[]; host: string }) {
  const t = useTranslations("CatalogLanding.buy"), l = useTranslations("CatalogLanding");
  return (
    <Card className="border-primary relative z-10" data-slot="landing-buy-box" id="buy" aria-labelledby="landing-buy-title">
      <CardHeader>
        <CardTitle id="landing-buy-title" className="text-lg text-balance">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col">
        {price && <p className="text-3xl font-bold tracking-tight">{price}</p>}
        {action && <div className={price ? "mt-6" : undefined}>{action}</div>}
        {featured && <>
          <Separator className="my-6" />
          <figure className="space-y-2">
            <Stars value={featured.rating} />
            <blockquote className="text-sm leading-relaxed">{featured.body}</blockquote>
            <figcaption className="text-muted-foreground text-xs">{featured.name || l("reviews.learner")}</figcaption>
          </figure>
        </>}
        {included.length > 0 && <>
          <Separator className="my-6" />
          <p className="mb-3 text-sm font-semibold">{t("included")}</p>
          <FeatureList features={included} />
        </>}
        <Separator className="my-6" />
        <p className="text-muted-foreground text-sm">{l("byHost", { host })}</p>
      </CardContent>
    </Card>
  );
}
