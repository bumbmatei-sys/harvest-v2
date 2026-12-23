/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/courses/course-detail/page.tsx. Harvest changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMoment, useReaderWhen } from "@/components/reader-zone";
import { ExternalLink, NotebookPen, RadioTower } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { LessonVideoPlayer } from "@/components/catalog/lesson-video";
import { LiveComments } from "@/components/communities/live/live-comments";
import { LivePrayerSheet } from "@/components/communities/live/live-prayer-sheet";
import { LivePrayerWall } from "@/components/communities/live/live-prayer-wall";
import { EmptyState } from "@/components/empty-state";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { StatusBadge } from "@/components/status-badge";
import { liveEmbedUrl, type LiveState } from "@/lib/community-live";
import type { StatusTone } from "@/lib/status-tone";

export type LiveStreamEvent = { id: string; title: string; videoId: string; state: LiveState; scheduledStart: string; startedAt: string | null; endedAt: string | null;
  commentsMode: "open" | "held" | "off"; donationLink: string | null };
/** The published sermon notes: the page index and one page, already converted to the docs read-only HTML on the server. */
export type LiveNotes = { title: string; pages: { id: number; title: string }[]; current: { id: number; title: string; html: string } | null };

export const liveTone: Record<LiveState, StatusTone> = { draft: "pending", scheduled: "info", live: "danger", ended: "neutral", replay: "success", cancelled: "neutral" };

/** Sermon notes: the docs read-only page view (shared docs page) with its page links. */
function NotesView({ notes, pageHref }: { notes: LiveNotes | null; pageHref: string }) {
  const t = useTranslations("CommunityLive.notes");
  if (!notes) return <EmptyState icon={NotebookPen} title={t("none")} />;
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
 * The member's Live page, the kit's course detail: the title row (on phones and tablets the notes open from an icon button into the side sheet), the
 * click-to-load player in the two-thirds column with the stream's actions under it (give while live, prayer request, control room for hosts), and the
 * side column with the live comments, the sermon notes and, while the stream is live where prayer collection is on, the members' prayer wall. On phones
 * the page is full screen with its own back bar and the comments (with the prayer wall as a second tab) sit under the player. While the stream is live the page tells the server the member is watching (heartbeat), at most every 30 seconds while visible.
 */
export function LiveStream({ slug, event, others, notes, pageHref, comments, prayer, controlRoom, backHref }: {
  slug: string; event: LiveStreamEvent; others: { id: string; title: string; state: LiveState }[]; notes: LiveNotes | null; /** The notes page address without its page number (`?event=<id>&page=`). */ pageHref: string;
  /** Live comments are on in this environment (L3 gate). */ comments: boolean;
  /** Prayer collection is allowed here (the server refuses it everywhere else). */ prayer: boolean;
  /** The control room address for hosts, when it is on. */ controlRoom: string | null; backHref: string;
}) {
  const t = useTranslations("CommunityLive"), give = useTranslations("WaysToGive.public"), moment = useMoment(), readerWhen = useReaderWhen(), router = useRouter();
  const [state, setState] = useState<LiveState>(event.state);
  const [tab, setTab] = useState<"comments" | "notes" | "wall">("comments");

  useEffect(() => {
    if (state !== "live") return;
    const beat = () => { if (document.visibilityState === "visible") void fetch(`/api/communities/${slug}/live/${event.id}/heartbeat`, { method: "POST" }).catch(() => undefined); };
    beat();
    const timer = setInterval(beat, 30_000);
    document.addEventListener("visibilitychange", beat);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", beat); };
  }, [slug, event.id, state]);

  const when = event.startedAt ? moment(event.startedAt, { dateStyle: "medium", timeStyle: "short" }) : readerWhen(event.scheduledStart);
  const notesView = <NotesView notes={notes} pageHref={pageHref} />;
  // The member wall read is only open while the stream is live.
  const wall = prayer && state === "live";
  const commentsView = comments ? <LiveComments slug={slug} eventId={event.id} state={event.state} commentsMode={event.commentsMode} onState={setState} />
    : <p className="text-sm text-muted-foreground">{t("comments.unavailable")}</p>;

  return (
    <div className="mx-auto max-w-7xl space-y-4 lg:space-y-6" data-phone-fullscreen="" data-live-stream={state}>
      <div className="lg:hidden"><PhoneDetailHeader title="" backLabel={t("back")} onBack={() => router.push(backHref)} /></div>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-xl font-bold tracking-tight break-words lg:text-2xl">{event.title}</h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <StatusBadge tone={liveTone[state]} label={t(`states.${state}`)} dot />
            <time dateTime={event.startedAt ?? event.scheduledStart}>{when}</time>
          </p>
        </div>
        <div className="flex shrink-0 gap-2 lg:hidden">
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline" size="sm" className="size-11" aria-label={t("notes.title")}>
                <NotebookPen aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-full overflow-y-auto pt-10 sm:max-w-md">
              <SheetTitle className="sr-only">{t("notes.title")}</SheetTitle>
              <div className="p-4">{notesView}</div>
            </SheetContent>
          </Sheet>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3 lg:gap-6">
        <div className="min-w-0 space-y-4 lg:col-span-2 lg:space-y-6">
          {state === "cancelled" ? <EmptyState icon={RadioTower} title={t("cancelled")} />
            : <LessonVideoPlayer key={event.id} video={{ provider: "youtube", id: event.videoId }} embedSrc={liveEmbedUrl(event.videoId)} title={event.title} />}
          <div className="flex flex-wrap items-center gap-2">
            {state === "live" && event.donationLink && <Button asChild className="min-h-11" data-live-give="">
              <a href={event.donationLink} target="_blank" rel="noopener noreferrer">{give("give")}<ExternalLink aria-hidden="true" /><span className="sr-only">{give("newTab")}</span></a>
            </Button>}
            {prayer && state === "live" && <LivePrayerSheet slug={slug} eventId={event.id} />}
            {controlRoom && <Button asChild variant="outline" className="min-h-11"><Link href={controlRoom} prefetch={false}><RadioTower aria-hidden="true" />{t("controlRoom")}</Link></Button>}
          </div>
          {others.length > 0 && <nav aria-label={t("otherStreams")} className="space-y-2">
            <h2 className="text-sm font-medium">{t("otherStreams")}</h2>
            <ul className="flex flex-wrap gap-2">{others.map((other) => <li key={other.id}>
              <Button asChild variant="ghost" className="min-h-11"><Link href={`?event=${other.id}`} prefetch={false}>{other.title}<StatusBadge tone={liveTone[other.state]} label={t(`states.${other.state}`)} /></Link></Button>
            </li>)}</ul>
          </nav>}
        </div>

        <div className="min-w-0 space-y-4 lg:col-span-1 lg:space-y-6">
          <Tabs value={wall || tab !== "wall" ? tab : "comments"} onValueChange={(value) => setTab(value as "comments" | "notes" | "wall")} className="min-w-0 gap-4">
            <TabsList aria-label={t("panels")} className={wall ? "max-lg:h-auto! max-lg:w-full max-lg:[&_[role=tab]]:min-h-11" : "max-lg:hidden"}>
              <TabsTrigger value="comments">{t("comments.title")}</TabsTrigger>
              <TabsTrigger value="notes" className="max-lg:hidden">{t("notes.title")}</TabsTrigger>
              {wall && <TabsTrigger value="wall">{t("wall.title")}</TabsTrigger>}
            </TabsList>
            {/* On phones the comments stay under the player unless the wall tab is chosen; the notes open from the sheet. */}
            <TabsContent value="comments" forceMount className={tab === "wall" && wall ? "min-w-0 data-[state=inactive]:hidden" : "min-w-0 data-[state=inactive]:lg:hidden"}>{commentsView}</TabsContent>
            <TabsContent value="notes" className="min-w-0 max-lg:hidden">{notesView}</TabsContent>
            {wall && <TabsContent value="wall" className="min-w-0"><LivePrayerWall slug={slug} eventId={event.id} /></TabsContent>}
          </Tabs>
        </div>
      </div>
    </div>
  );
}
