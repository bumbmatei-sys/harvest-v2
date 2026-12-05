/** Derived from Shadcn UI Kit item profile-block4 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (public catalog screens). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { ChevronDown, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Separator } from "@/components/ui/separator";
import type { CreatorProfileView } from "@/lib/creator-page";

/**
 * "About" of a creator page (kit item profile-block4: a card with a short text, badges, then a label and value list), with what the ministry chose to publish:
 * the description, the tradition and service times as badges, and one row per place with its address, its times and a maps link. Nothing private is read here
 * (the server sends only public fields). From 1024px it is the card under the summary; on a phone it is one collapsed row so the listings stay first.
 */
function AboutBody({ view }: { view: CreatorProfileView }) {
  const t = useTranslations("Creator");
  const badges = [view.tradition, ...view.serviceTimes].filter(Boolean) as string[];
  return <div className="flex flex-col gap-4">
    {view.description && <p className="leading-relaxed break-words text-muted-foreground">{view.description}</p>}
    {badges.length > 0 && <>
      {view.description && <Separator />}
      <section className="flex flex-col gap-2.5">
        <h3 className="text-xs font-medium text-muted-foreground">{t("about.times")}</h3>
        <ul className="flex flex-wrap gap-1.5">{badges.map((badge) => <li key={badge}><Badge variant="outline" className="whitespace-normal break-words">{badge}</Badge></li>)}</ul>
      </section>
    </>}
    {view.places.length > 0 && <>
      <Separator />
      <dl className="grid gap-3" data-creator-places="">
        {view.places.map((place) => <div key={place.key} className="grid gap-1 sm:grid-cols-[7rem_1fr] sm:gap-3">
          <dt className="text-muted-foreground">{place.name}</dt>
          <dd className="min-w-0 space-y-1 break-words">
            <span className="block">{place.label}</span>
            {place.serviceTimes.length > 0 && <span className="block text-xs text-muted-foreground">{place.serviceTimes.join(" · ")}</span>}
            <a href={place.mapsHref} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-xs underline-offset-4 hover:underline lg:min-h-0">
              {t("about.maps")}<ExternalLink className="size-3" aria-hidden="true" /><span className="sr-only"> {place.name}</span>
            </a>
          </dd>
        </div>)}
      </dl>
    </>}
    {view.socials.length > 0 && <>
      <Separator />
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">{view.socials.map((link) => <li key={link.url}>
        <a href={link.url} target="_blank" rel="nofollow noopener noreferrer ugc" className="inline-flex min-h-11 items-center underline-offset-4 hover:underline lg:min-h-0">{link.label}</a>
      </li>)}</ul>
    </>}
  </div>;
}

export function CreatorAbout({ view }: { view: CreatorProfileView }) {
  const t = useTranslations("Creator");
  if (!view.hasAbout) return null;
  return <>
    <Card className="hidden lg:flex" data-creator-about="">
      <CardHeader><CardTitle><h2 className="text-base font-semibold">{t("about.title")}</h2></CardTitle></CardHeader>
      <CardContent><AboutBody view={view} /></CardContent>
    </Card>
    <Collapsible className="rounded-2xl border bg-card lg:hidden" data-creator-about-phone="">
      <CollapsibleTrigger className="group flex min-h-11 w-full items-center justify-between gap-3 px-4 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {t("about.title")}<ChevronDown className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
      </CollapsibleTrigger>
      <CollapsibleContent className="px-4 pb-4"><AboutBody view={view} /></CollapsibleContent>
    </Collapsible>
  </>;
}
