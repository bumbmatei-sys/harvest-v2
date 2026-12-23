/** Derived from Shadcn UI Kit item hero12 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Product landing page). Local changes: docs/ui-sources.md. */
import { noPhoto } from "@/components/catalog/course-page/no-photo";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Dot } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { CatalogKind } from "@/lib/catalog";
import type { PublicLanding } from "@/lib/catalog-landing";
import { authorPath } from "@/lib/creator-page";
import { Stars } from "./landing-review-card";
import { SaleCountdown } from "./sale-countdown";
import LandingGallery from "./landing-gallery";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");

/** The landing's top bar inside the public frame: the creator (ministry) avatar and name, and Sign in when signed out. */
export function LandingNav({ host, signInHref }: { host: string; signInHref: string | null }) {
  const t = useTranslations("CatalogLanding");
  return (
    <nav aria-label={t("creatorLabel")} className="flex w-full items-center justify-between gap-3">
      <p className="flex min-w-0 items-center gap-2">
        <Avatar size="lg" aria-hidden="true"><AvatarFallback className={noPhoto}>{initials(host)}</AvatarFallback></Avatar>
        <span className="truncate text-lg font-bold">{host}</span>
      </p>

      <div className="flex items-center gap-3">
        {signInHref && <Button
          variant="outline"
          className="min-h-11 rounded-full lg:min-h-9"
          asChild
        >
          <Link href={signInHref}>{t("signIn")}</Link>
        </Button>}
      </div>
    </nav>
  );
}

/**
 * Hero: rating line, big title, subtitle, the meta line ("By X" (the author, linked to their author page, when they have one) · N modules · N files · N people have it · N reviews"), a sale pill with a live countdown, the primary
 * button to the buy box and the gallery (cover, then the about photo; the course or download art when there is no image).
 */
export function LandingHero({ landing, kind, cta, note, ctaHref = "#buy", images = [], compact = false }: { landing: PublicLanding; kind: CatalogKind; /** Null where there is nothing to do: no button. */ cta: string | null; /** The line shown in the button's place, such as "Not open yet". */ note?: string; /** Where the primary button goes: the buy box, or for someone who has it, the lessons or files. */ ctaHref?: string; /** Published image routes in order: the cover, then the about photo, each only when set. */ images?: string[];
  /**
   * Inside the ministry app (founder, 6 Dec 2026): the title block comes first, left-aligned beside a smaller gallery (a stacked, width-capped cover on
   * phones), instead of the centred hero over a full-width image. The same pieces in the same order.
   */
  compact?: boolean }) {
  const t = useTranslations("CatalogLanding");
  const meta = [
    // The author's name links to their public author page when they have one; otherwise the ministry's name, as before.
    landing.shownAuthor ? <span key="author" className="inline-flex items-center gap-2" data-landing-author="">
      {landing.shownAuthor.photoSrc && <Avatar aria-hidden="true" className="size-7"><AvatarImage src={landing.shownAuthor.photoSrc} alt="" /></Avatar>}
      {t.rich("byAuthor", { name: landing.shownAuthor.name, link: (chunks) => <Link href={landing.shownAuthor!.href} className="inline-flex min-h-11 min-w-11 items-center underline-offset-4 hover:underline lg:min-h-0 lg:min-w-0">{chunks}</Link> })}
      {landing.shownAuthor.line && <span className="text-muted-foreground">{landing.shownAuthor.line}</span>}
    </span> : landing.author ? t.rich("byAuthor", { name: landing.author.name, link: (chunks) => <Link href={authorPath(landing.author!.tenantId, landing.author!.id)}
      className="inline-flex min-h-11 min-w-11 items-center underline-offset-4 hover:underline lg:min-h-0 lg:min-w-0">{chunks}</Link> }) : t("byHost", { host: landing.host }),
    ...(landing.stats.modules > 0 ? [t("meta.modules", { count: landing.stats.modules })] : []),
    ...(landing.stats.lessons > 0 ? [t("meta.lessons", { count: landing.stats.lessons })] : []),
    ...(landing.stats.files > 0 ? [t("meta.files", { count: landing.stats.files })] : []),
    landing.stats.people === null ? t("meta.fewPeople") : t("meta.people", { count: landing.stats.people }),
  ];
  return (
    <div className="relative w-full" data-landing-hero={compact ? "compact" : undefined}>
      {/* Hero Content */}
      <div className={compact ? "grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-10" : "flex flex-col items-center py-10 text-center md:py-16"}>
        <div className={compact ? "flex min-w-0 flex-col items-start" : "contents"}>
        {landing.rating.average !== null && <div className={cn("mb-6 flex flex-col gap-3 sm:flex-row", compact ? "mb-4 items-start" : "items-center")}>
          <div className={cn("flex flex-col gap-0.5 sm:items-start", compact ? "items-start" : "items-center")}>
            <div className="flex gap-1">
              <Stars value={landing.rating.average} />
            </div>
            <span className="text-foreground text-xs">
              {t("meta.ratingLine", { average: landing.rating.average.toFixed(1), count: landing.rating.count })}
            </span>
          </div>
        </div>}

        <h1 className={cn("max-w-4xl leading-tight font-bold text-balance break-words", compact ? "text-3xl md:text-4xl" : "text-4xl md:text-5xl")}>
          {landing.title}
        </h1>
        {(landing.subtitle || landing.summary) && <p className={cn("text-muted-foreground max-w-2xl text-lg leading-relaxed text-balance", compact ? "mt-3" : "mt-6")}>
          {landing.subtitle || landing.summary}
        </p>}
        <ul className={cn("text-muted-foreground mt-4 flex flex-wrap gap-x-2 gap-y-1 text-sm", !compact && "justify-center")} aria-label={t("creatorLabel")}>
          {meta.map((part, index) => <li key={index} className="flex items-center gap-2">{index > 0 && <Dot aria-hidden="true" className="size-4" />}{part}</li>)}
        </ul>
        {landing.price?.saleEndsAt && <Badge variant="destructive" className="mt-6 gap-2 px-3 py-1 text-sm dark:bg-destructive">
          {t("salePill")}<SaleCountdown endsAt={landing.price.saleEndsAt} />
        </Badge>}
        {cta && <div className={cn("flex items-center gap-3", compact ? "mt-6" : "mt-10 mb-12")}>
          <Button size="lg" className="min-h-11 rounded-full md:h-12" asChild>
            <Link href={ctaHref}>{cta}</Link>
          </Button>
        </div>}
        {!cta && note && <p role="note" className={cn("font-semibold", compact ? "mt-6" : "mt-8 mb-10")} data-landing-note="">{note}</p>}
        </div>
        <LandingGallery images={images} kind={kind} seed={landing.slug} className={compact ? "w-full max-w-sm lg:max-w-none" : "w-full max-w-4xl"} />
      </div>
    </div>
  );
}
