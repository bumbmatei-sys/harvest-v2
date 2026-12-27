/** Harvest-owned composition of the shared builder header, phone drawer, chips and video facade (design approved 23 Dec 2026). No new kit code. */
"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Ellipsis, ExternalLink, FileText, Gift, RadioTower } from "lucide-react";

import { BuilderHeader } from "@/components/builder/builder-phone";
import { CalmCover } from "@/components/cards/calm-cover";
import { LessonVideoPlayer } from "@/components/catalog/lesson-video";
import { LiveComments } from "@/components/communities/live/live-comments";
import { LivePrayerSheet } from "@/components/communities/live/live-prayer-sheet";
import { LivePrayerWall } from "@/components/communities/live/live-prayer-wall";
import { EmptyState } from "@/components/empty-state";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLiveTime } from "@/components/livestream/live-time";
import { liveEmbedUrl, type LiveState } from "@/lib/community-live";
import type { StatusTone } from "@/lib/status-tone";
import { goUp } from "@/lib/go-up";

export type LiveStreamEvent = { id: string; title: string; videoId: string; state: LiveState; scheduledStart: string; startedAt: string | null; endedAt: string | null;
  commentsMode: "open" | "held" | "off"; donationLink: string | null; cover: string | null };
/** The published sermon notes: the page index and one page, already converted to the docs read-only HTML on the server. */
export type LiveNotes = { title: string; pages: { id: number; title: string }[]; current: { id: number; title: string; html: string } | null };

export const liveTone: Record<LiveState, StatusTone> = { draft: "pending", scheduled: "info", live: "danger", ended: "neutral", replay: "success", cancelled: "neutral" };
const pill = "h-11 min-h-11 flex-1 rounded-full border-0 bg-card font-semibold shadow-soft";

/** Sermon notes: the docs read-only page view (shared docs page) with its page links. */
function NotesView({ notes, pageHref }: { notes: LiveNotes; pageHref: string }) {
  const t = useTranslations("CommunityLive.notes");
  return <div className="min-w-0 space-y-4" data-live-notes="">
    <h3 className="text-lg font-semibold break-words">{notes.current?.title || notes.title || t("untitled")}</h3>
    {notes.pages.length > 1 && <nav aria-label={t("pages")} className="flex flex-wrap gap-x-3 border-b pb-2 text-sm">
      {notes.pages.map((page) => <Link key={page.id} href={`${pageHref}${page.id}`} scroll={false} prefetch={false} aria-current={page.id === notes.current?.id ? "page" : undefined}
        className={page.id === notes.current?.id ? "inline-flex min-h-11 items-center font-semibold" : "inline-flex min-h-11 items-center text-muted-foreground underline-offset-2 hover:underline"}>{page.title || t("untitled")}</Link>)}
    </nav>}
    {notes.current && <div className="docs-prose min-w-0 break-words" dangerouslySetInnerHTML={{ __html: notes.current.html }} />}
  </div>;
}

/**
 * The member's watch page: the cover with tap-to-play (nothing is asked of the video's host before that), Prayer, Notes and Give under it, then the
 * live comments with the prayer wall beside them. On a desktop the video is on the left and the comments on the right. While the stream is live the
 * page tells the server the member is watching (heartbeat), at most every 30 seconds while visible.
 */
export function LiveStream({ slug, community, event, others, notes, pageHref, comments, prayer, controlRoom, backHref }: {
  slug: string; community: string; event: LiveStreamEvent; others: { id: string; title: string; state: LiveState }[]; notes: LiveNotes | null; /** The notes page address without its page number (`?event=<id>&page=`). */ pageHref: string;
  /** Live comments are on in this environment (L3 gate). */ comments: boolean;
  /** Prayer collection is allowed here and switched on for this stream. */ prayer: boolean;
  /** The control room address for hosts, when it is on. */ controlRoom: string | null; backHref: string;
}) {
  const t = useTranslations("CommunityLive"), give = useTranslations("WaysToGive.public"), common = useTranslations("ComponentsAppShell"), time = useLiveTime(), router = useRouter();
  const [state, setState] = useState<LiveState>(event.state);
  const [tab, setTab] = useState<"comments" | "wall">("comments");
  const [sheet, setSheet] = useState<"notes" | "more" | null>(null);

  useEffect(() => {
    if (state !== "live") return;
    const beat = () => { if (document.visibilityState === "visible") void fetch(`/api/communities/${slug}/live/${event.id}/heartbeat`, { method: "POST" }).catch(() => undefined); };
    beat();
    const timer = setInterval(beat, 30_000);
    document.addEventListener("visibilitychange", beat);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", beat); };
  }, [slug, event.id, state]);

  const when = time.when(event.startedAt ?? event.scheduledStart);
  // The member wall read is only open while the stream is live.
  const wall = prayer && state === "live";
  const shown = wall ? tab : "comments";
  const commentsView = comments ? <LiveComments slug={slug} eventId={event.id} state={event.state} commentsMode={event.commentsMode} onState={setState} />
    : <p className="text-sm text-muted-foreground">{t("comments.unavailable")}</p>;
  const more = controlRoom || others.length > 0
    ? <PhoneRoundButton label={t("more")} onClick={() => setSheet("more")} data-live-more=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton> : undefined;

  return (
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-4 p-4 max-lg:h-dvh max-lg:min-h-[42rem] max-lg:pb-0 lg:gap-6 lg:p-6" data-phone-fullscreen="" data-live-stream={state}>
      <div className="contents lg:hidden"><BuilderHeader title={event.title} savedNote={community} onBack={() => goUp(router, backHref)} menu={more} /></div>
      <div className="hidden items-center justify-between gap-3 lg:flex">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight">{event.title}</h1>
          <p className="truncate text-sm text-muted-foreground">{[community, t(`states.${state}`), when].join(" · ")}</p>
        </div>
        {more}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:grid lg:flex-none lg:grid-cols-3 lg:gap-6">
        <div className="min-w-0 space-y-3 lg:col-span-2">
          {state === "cancelled" ? <EmptyState icon={RadioTower} title={t("cancelled")} />
            : <div className="relative">
              <LessonVideoPlayer key={event.id} video={{ provider: "youtube", id: event.videoId }} embedSrc={liveEmbedUrl(event.videoId)} title={event.title} poster={event.cover ?? undefined} art={<CalmCover seed={event.id} />} />
              {state === "live" && <span className="pointer-events-none absolute start-2.5 top-2.5 rounded-lg bg-[var(--live-red)] px-2 py-0.5 text-xs font-bold text-[var(--live-red-fg)]">{t("states.live").toUpperCase()}</span>}
            </div>}
          {state !== "live" && state !== "cancelled" && <p className="text-sm text-muted-foreground lg:hidden">{[t(`states.${state}`), when].join(" · ")}</p>}
          {(wall || notes || (state === "live" && event.donationLink)) && <div className="flex gap-2.5">
            {prayer && state === "live" && <LivePrayerSheet slug={slug} eventId={event.id} className={pill} />}
            {notes && <Button type="button" variant="ghost" data-round="" className={pill} onClick={() => setSheet("notes")} data-live-notes-open=""><FileText aria-hidden="true" />{t("notesShort")}</Button>}
            {state === "live" && event.donationLink && <Button asChild variant="ghost" data-round="" className={pill} data-live-give="">
              <a href={event.donationLink} target="_blank" rel="noopener noreferrer"><Gift aria-hidden="true" />{give("give")}<ExternalLink aria-hidden="true" className="size-3" /><span className="sr-only">{give("newTab")}</span></a>
            </Button>}
          </div>}
        </div>

        <Tabs value={shown} onValueChange={(value) => setTab(value as "comments" | "wall")} className="min-h-0 min-w-0 flex-1 gap-3 lg:col-span-1 lg:flex-none">
          {wall && <TabsList aria-label={t("panels")} className="h-auto! w-full [&_[role=tab]]:min-h-11 [&_[role=tab]]:flex-1">
            <TabsTrigger value="comments">{t("comments.title")}</TabsTrigger>
            <TabsTrigger value="wall">{t("wall.title")}</TabsTrigger>
          </TabsList>}
          {/* Comments stay mounted so the poll and what is typed survive a look at the wall. */}
          <TabsContent value="comments" forceMount className="flex min-h-0 min-w-0 flex-col data-[state=inactive]:hidden">{commentsView}</TabsContent>
          {wall && <TabsContent value="wall" className="min-w-0"><LivePrayerWall slug={slug} eventId={event.id} /></TabsContent>}
        </Tabs>
      </div>

      <PhoneSheet open={sheet !== null} onOpenChange={(open) => { if (!open) setSheet(null); }}>
        {sheet === "notes" && notes && <PhoneSheetContent title={t("notes.title")} closeLabel={common("phoneBack")} className="overflow-y-auto"><NotesView notes={notes} pageHref={pageHref} /></PhoneSheetContent>}
        {sheet === "more" && <PhoneSheetContent title={t("more")} closeLabel={common("phoneBack")} className="overflow-y-auto">
          {controlRoom && <Link href={controlRoom} prefetch={false} className={phoneSheetOption}><RadioTower aria-hidden="true" />{t("controlRoom")}</Link>}
          {others.map((other) => <Link key={other.id} href={`?event=${other.id}`} prefetch={false} onClick={() => setSheet(null)} className={phoneSheetOption}><span className="min-w-0 truncate">{other.title}</span><span className="ms-auto text-xs text-muted-foreground">{t(`states.${other.state}`)}</span></Link>)}
        </PhoneSheetContent>}
      </PhoneSheet>
    </div>
  );
}
