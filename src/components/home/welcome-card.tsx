/** Harvest-owned composition of the shared Card, Button and app tile (`AppTile`); no kit code of its own. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";

/** Which of the three places are open here; each tile shows only where its page does. */
export type WelcomeStarts = { church: boolean; bible: boolean; discover: boolean };

/** The first visit to the personal Home: where to start, as one tile per place in that place's own colour. */
export function WelcomeCard({ church, bible, discover, failed, onClose, className }: WelcomeStarts & { failed: boolean; onClose: () => void; className?: string }) {
  const t = useTranslations("PersonalHome.body");
  const tiles = [church && { app: "churches", href: "/account/churches", label: t("findChurch") }, bible && { app: "bible", href: "/bible", label: t("readBible") }, discover && { app: "discover", href: "/discover", label: t("welcomeDiscover") }]
    .filter((tile): tile is { app: string; href: string; label: string } => Boolean(tile));
  return <Card className={cn("shadow-soft gap-0 rounded-[17px] py-0", className)} role="region" aria-labelledby="home-welcome-title" data-home-welcome="">
    <CardContent className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {/* Not a heading: the page's own heading already says it, so a screen reader hears it once. */}
          <p id="home-welcome-title" className="text-lg font-semibold tracking-tight">{t("welcomeTitle")}</p>
          <p className="text-muted-foreground mt-0.5 text-sm">{t("welcomeLine")}</p>
        </div>
        <Button type="button" variant="ghost" size="icon" className="-me-2.5 -mt-2.5 size-11 shrink-0" aria-label={t("closeWelcome")} onClick={onClose}><X aria-hidden="true" /></Button>
      </div>
      {tiles.length > 0 && <ul className="mt-3 grid auto-cols-fr grid-flow-col gap-2.5">{tiles.map((tile) => {
        const { icon, tone } = phoneAppPresentation(tile.app);
        return <li key={tile.app} className="min-w-0">
          <Link href={tile.href} prefetch={false} data-welcome-tile={tile.app} style={{ "--welcome-tone": `var(--hv-tile-${tone})` } as React.CSSProperties}
            className="flex h-full min-h-[100px] flex-col items-center gap-2 rounded-[14px] bg-[color-mix(in_srgb,var(--welcome-tone)_11%,var(--card))] px-1.5 py-3 text-center text-[13px] leading-tight font-medium outline-none transition-[transform,background-color] duration-150 hover:bg-[color-mix(in_srgb,var(--welcome-tone)_17%,var(--card))] active:scale-[0.97] active:bg-[color-mix(in_srgb,var(--welcome-tone)_24%,var(--card))] focus-visible:ring-[3px] focus-visible:ring-ring dark:bg-[color-mix(in_srgb,var(--welcome-tone)_20%,var(--card))] lg:min-h-[72px] lg:flex-row lg:gap-3 lg:px-4 lg:text-start lg:text-sm">
            <AppTile app={{ icon, tone }} className="size-12 rounded-[14px] [&>svg]:size-6" />
            <span className="line-clamp-2 min-w-0">{tile.label}</span>
          </Link>
        </li>;
      })}</ul>}
      {failed && <p role="alert" className="text-destructive mt-2 text-sm">{t("couldNotSavePrefs")}</p>}
    </CardContent>
  </Card>;
}
