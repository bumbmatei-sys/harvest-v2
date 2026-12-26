/** Harvest-owned, from the approved public-page drawings: cards with a picture (article, video, event, community, course, download, fundraiser). */
import type { ReactNode } from "react";
import { CardAction, CardPicture, CardTitle, wholeLink, type CardLink } from "@/components/cards/card-parts";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ON_PICTURE } from "@/lib/theme-registry";
import { cn } from "@/lib/utils";

type Common = { seed: string; picture?: string | null; title: ReactNode; link?: CardLink; level?: 2 | 3; className?: string };

/** A card with no button of its own is one link from edge to edge. */
function Linked({ link, children }: { link?: CardLink; children: ReactNode }) {
  return link ? <a {...link} className={cn("block h-full rounded-xl", wholeLink)}>{children}</a> : children;
}

/** The one thing to notice (the next service, the latest story): words on the picture, and a small note in its corner. */
export function FeatureCard({ seed, picture, title, line, note, link, level, className }: Common & { line?: ReactNode; note?: ReactNode }) {
  return <Linked link={link}><Card className={cn("relative gap-0 overflow-hidden border-0 py-0", className)}>
    <CardPicture picture={picture} seed={seed} className="aspect-[15/8]" />
    {note && <span className="absolute start-3 top-3 rounded-lg bg-background/90 px-2.5 py-1 text-xs font-semibold">{note}</span>}
    {/* A shade under the words, so they read on any picture. */}
    <div className="absolute inset-x-0 bottom-0 px-4 pt-10 pb-3" style={{ color: ON_PICTURE.text, backgroundImage: `linear-gradient(to top, ${ON_PICTURE.shade} 40%, transparent)` }}>
      <CardTitle level={level} className="text-xl font-bold">{title}</CardTitle>
      {line && <p className="truncate text-sm">{line}</p>}
    </div>
  </Card></Linked>;
}

/**
 * A picture, then the words. `badge` sits on the picture's corner (an event's date), `mark` overlaps its lower edge (a community's initials),
 * `center` sits in its middle (a play button), `children` go under the line (a description, an author), `action` beside the words.
 * An event's own button stays quiet until the person has answered; no card shows a price.
 */
export function MediaCard({ seed, picture, title, line, link, action, badge, mark, center, children, level, compact = false, className }: Common & { line?: ReactNode; action?: ReactNode; badge?: ReactNode; mark?: ReactNode; center?: ReactNode; children?: ReactNode; compact?: boolean }) {
  const stretched = action || center;
  const card = <Card className={cn("relative h-full gap-0 overflow-hidden border-0 py-0", className)}>
    <div className="relative">
      <CardPicture picture={picture} seed={seed} className={compact ? "aspect-[8/5]" : "aspect-[15/7]"} />
      {badge && <span className="absolute start-3 top-3">{badge}</span>}
      {center && <CardAction className="pointer-events-none absolute inset-0 justify-center">{center}</CardAction>}
      {mark && <span className="absolute start-4 bottom-0 translate-y-1/2">{mark}</span>}
    </div>
    <div className={cn("flex items-center gap-3 px-4 py-3", mark && "pt-8")}>
      <div className="min-w-0 flex-1">
        <CardTitle link={stretched ? link : undefined} level={level} className={compact ? "text-sm" : undefined}>{title}</CardTitle>
        {line && <p className="truncate text-sm text-muted-foreground">{line}</p>}
        {children}
      </div>
      {action && <CardAction>{action}</CardAction>}
    </div>
  </Card>;
  return stretched ? card : <Linked link={link}>{card}</Linked>;
}

/** Below this many supporters an amount says more about the givers than about the goal, so none is shown. */
export const fundraiserShownFrom = 5;

/** A fundraiser: its picture, its name, and how far it has got once enough people have given. `amount` is the written sum ("€3,200 of €5,000"). */
export function FundraiserCard({ seed, picture, title, link, action, supporters, percent, amount, amountLabel, level, className }: Common & { action?: ReactNode; supporters: number; percent: number; amount: ReactNode; /** Names the bar for screen readers. */ amountLabel: string }) {
  const shown = supporters >= fundraiserShownFrom;
  return <Card className={cn("relative gap-0 overflow-hidden border-0 py-0", className)}>
    <CardPicture picture={picture} seed={seed} className="aspect-[3/1]" />
    <div className="space-y-3 px-4 py-3">
      <CardTitle link={link} level={level}>{title}</CardTitle>
      {shown && <Progress value={Math.min(100, Math.max(0, percent))} aria-label={amountLabel} />}
      <div className="flex min-h-11 items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-muted-foreground">{shown ? amount : null}</p>
        {action && <CardAction>{action}</CardAction>}
      </div>
    </div>
  </Card>;
}
