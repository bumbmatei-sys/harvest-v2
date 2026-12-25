import "@/components/docs/docs-prose.css";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { RadioTower } from "lucide-react";
import { getDb } from "@/db/client";
import { docToHtml } from "@/lib/docs-convert";
import type { DocContent } from "@/lib/docs";
import { forumContext } from "@/server/community-forum";
import { communityLiveEnabled, listLiveEvents, liveTimeZone, readLiveNotes } from "@/server/community-live";
import { defaultLiveEvent, memberLiveStates } from "@/lib/community-live-view";
import { communityLiveCommentsEnabled } from "@/server/community-live-comments";
import { communityLiveControlEnabled } from "@/server/community-live-control";
import { livePrayerCollectionEnabled } from "@/server/community-live-prayer";
import { liveAutoCloseDue } from "@/lib/community-live";
import { docsEnabled } from "@/server/docs-access";
import { AccessError } from "@/server/permissions";
import { pageSession } from "@/server/page-session";
import { EmptyState } from "@/components/empty-state";
import { MinistryTimeZoneProvider } from "@/components/crm/ministry-time-zone";
import { clockLocale } from "@/server/clock-locale";
import { liveCoverSrc } from "@/components/livestream/live-cover";
import { LiveStream, type LiveNotes } from "@/components/communities/live/live-stream";

// Community Live member page: active members only (the member layout sends everyone else to the community's public page); behind the Live gate.

type NotesRead = { document: { title: string | null; pages: { id: number; title: string | null }[] }; page: { id: number; title: string | null; content: unknown } | null };

export default async function LivePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ event?: string; page?: string }> }) {
  if (!communityLiveEnabled()) notFound();
  const session = await pageSession("personal"), { slug } = await params, { event: wanted, page } = await searchParams, db = getDb(), me = session.user.id;
  const ctx = await forumContext(db, me, slug);
  if (!ctx) redirect(`/communities/${encodeURIComponent(slug)}`);
  // A stream past its limit reads as ended here even before a manager's read has closed it in the database (members may not write).
  const events = (await listLiveEvents(db, me, ctx.slug))
    .map((item) => liveAutoCloseDue(item.state, item.started_at ? new Date(item.started_at) : null, new Date()) ? { ...item, state: "ended" as const } : item).filter((event) => memberLiveStates.includes(event.state));
  const event = events.find((item) => item.id === wanted) ?? defaultLiveEvent(events);
  const t = await getTranslations("CommunityLive");
  if (!event) return <div className="p-4 lg:p-6"><EmptyState illustration="emptyLive" icon={RadioTower} title={t("empty")} /></div>;
  let notes: LiveNotes | null = null;
  if (docsEnabled()) {
    const read = await readLiveNotes(db, me, ctx.slug, event.id, false, page ?? null).then((value) => value as unknown as NotesRead, (error: unknown) => {
      if (error instanceof AccessError || (error as { name?: string })?.name === "ZodError") return null;
      throw error;
    });
    if (read) notes = { title: read.document.title ?? "", pages: read.document.pages.map((item) => ({ id: item.id, title: item.title ?? "" })),
      current: read.page ? { id: read.page.id, title: read.page.title ?? "", html: docToHtml(read.page.content as DocContent) } : null };
  }
  const control = communityLiveControlEnabled() && ctx.canModerate ? `/communities/${ctx.slug}/live/control-room?event=${event.id}` : null;
  const [timeZone, clock] = await Promise.all([liveTimeZone(db, me, ctx.slug), clockLocale(me).catch(() => "en-US")]);
  return <MinistryTimeZoneProvider timeZone={timeZone} clockLocale={clock}><LiveStream slug={ctx.slug} community={ctx.name} backHref={`/communities/${ctx.slug}/forum`} comments={communityLiveCommentsEnabled()} prayer={livePrayerCollectionEnabled() && event.prayers_enabled} controlRoom={control}
      event={{ id: event.id, title: event.title, videoId: event.provider_video_id, state: event.state, scheduledStart: event.scheduled_start, startedAt: event.started_at,
        endedAt: event.ended_at, commentsMode: event.comments_mode, donationLink: event.donation_link ?? null,
        cover: event.cover_file_id ? liveCoverSrc(ctx.slug, event.id, event.cover_file_id) : null }}
      others={events.filter((item) => item.id !== event.id).map((item) => ({ id: item.id, title: item.title, state: item.state }))}
      notes={notes} pageHref={`?event=${event.id}&page=`} /></MinistryTimeZoneProvider>;
}
