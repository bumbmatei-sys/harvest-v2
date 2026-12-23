/** Harvest-owned: a livestream's cover picture, or a plain panel without one, with its LIVE mark. No kit code. */
import { useTranslations } from "next-intl";
import { CalmCover } from "@/components/cards/calm-cover";
import { cn } from "@/lib/utils";

export const liveCoverSrc = (slug: string, eventId: string, fileId: string) => `/api/communities/${slug}/live/${eventId}/cover?v=${fileId}`;

export function LiveCover({ src, seed, live, className, children }: { src: string | null; /** The stream (or, before it exists, its community): picks the landscape used without a picture. */ seed: string; live?: boolean; className?: string; children?: React.ReactNode }) {
  const t = useTranslations("Livestream");
  return <div data-live-cover="" className={cn("relative aspect-video w-full overflow-hidden rounded-[18px] bg-[var(--hv-field)]", className)}>
    {src ? /* A signed, short-lived address: next/image cannot cache it. */
      /* eslint-disable-next-line @next/next/no-img-element */
      <img src={src} alt="" className="absolute inset-0 size-full object-cover" />
      /* Without a picture: the shared calm cover. */
      : <CalmCover seed={seed} className="absolute inset-0" />}
    {live && <span className="absolute start-2.5 top-2.5 rounded-lg bg-[var(--live-red)] px-2 py-0.5 text-xs font-bold text-[var(--live-red-fg)]">{t("live")}</span>}
    {children}
  </div>;
}
