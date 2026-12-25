/** Harvest-owned, from the drawings of 24 Dec 2026: the community card with its public picture and Join, on the shared media card. */
"use client";
import { useTranslations } from "next-intl";
import { MediaCard } from "@/components/cards/media-cards";
import { useAppBase } from "@/components/public-ministry/app-base";
import { Button } from "@/components/ui/button";

export function BioCommunity({ name, tagline, slug, picture, join, preview, onOpen }: {
  name: string; tagline: string | null; slug: string; picture?: string | null; /** A visitor can ask to join; otherwise the button only opens the page. */ join?: boolean; preview: boolean; onOpen?: (event: React.MouseEvent) => void;
}) {
  const t = useTranslations("LinkInBio.public"), app = useAppBase();
  const stop = preview ? (event: React.MouseEvent) => event.preventDefault() : undefined;
  const link = { href: `${app}/communities/${slug}`, onClick: preview ? stop : onOpen, tabIndex: preview ? -1 : undefined };
  return <section aria-label={t("communityLabel")} className="space-y-2.5" data-bio-community>
    <h2 className="px-1 text-[15px] font-bold">{t("communityLabel")}</h2>
    <MediaCard seed={slug || name} picture={picture?.startsWith("/") ? `${app}${picture}` : picture} title={name} line={tagline && <span className="block whitespace-normal">{tagline}</span>} level={3} link={link}
      action={<Button asChild data-accent-action="" className="min-h-11 rounded-full px-5"><a {...link} tabIndex={-1} aria-hidden="true">{join ? t("join") : t("view")}</a></Button>} />
  </section>;
}
