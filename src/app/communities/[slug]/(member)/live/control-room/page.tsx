import { notFound } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { autoCloseLiveEvents, listLiveEvents, liveTimeZone } from "@/server/community-live";
import { communityLiveControlEnabled, getLiveControlRoom } from "@/server/community-live-control";
import { livePrayerCollectionEnabled } from "@/server/community-live-prayer";
import { forumContext } from "@/server/community-forum";
import { AccessError, can } from "@/server/permissions";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { LiveControlRoom, type ControlRoom } from "@/components/communities/live/live-control-room";
import { MinistryTimeZoneProvider } from "@/components/crm/ministry-time-zone";
import { clockLocale } from "@/server/clock-locale";
import { liveCoverSrc } from "@/components/livestream/live-cover";

// Community Live control room (L5): community owners, admins and moderators only; everyone else gets the same not found. Behind the Live gates.
export default async function LiveControlRoomPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ event?: string }> }) {
  if (!communityLiveControlEnabled()) notFound();
  const session = await pageSession("personal"), { slug } = await params, { event } = await searchParams, db = getDb(), me = session.user.id;
  const eventId = event && z.uuid().safeParse(event).success ? event : undefined;
  const missing = (error: unknown) => { if (error instanceof AccessError && error.status === 404) notFound(); throw error; };
  const read = () => getLiveControlRoom(db, me, slug, eventId).catch(missing) as Promise<ControlRoom>;
  let room = await read();
  // There is no scheduler: an owner's or admin's read ends a stream past its limit.
  if (room.canManage && (room.selectedEvent?.autoCloseDue || room.activeEvent?.autoCloseDue)) {
    await autoCloseLiveEvents(db, me, slug);
    room = await read();
  }
  const selected = room.selectedEvent ?? room.activeEvent;
  const [record] = selected ? await listLiveEvents(db, me, slug, selected.id).catch(missing) : [];
  // Back goes to the ministry's Livestream page for someone who manages it there, and to the stream otherwise.
  const watchHref = `/communities/${encodeURIComponent(slug)}/live${selected ? `?event=${selected.id}` : ""}`;
  const ctx = await forumContext(db, me, slug);
  const ministry = ctx ? await getWorkspace(db, me, ctx.tenantId).then((workspace) => can(workspace.role, "communities:manage"), (error: unknown) => { if (error instanceof AccessError) return false; throw error; }) : false;
  const [timeZone, clock] = await Promise.all([liveTimeZone(db, me, slug), clockLocale(me).catch(() => "en-US")]);
  return <MinistryTimeZoneProvider timeZone={timeZone} clockLocale={clock}><LiveControlRoom key={selected?.id ?? "none"} slug={slug} initial={room} prayer={livePrayerCollectionEnabled() && (record?.prayers_enabled ?? true)}
    video={record ? { videoId: record.provider_video_id, cover: record.cover_file_id ? liveCoverSrc(slug, record.id, record.cover_file_id) : null } : null}
    backHref={ministry && ctx ? `/workspaces/${ctx.tenantId}/livestream` : watchHref} watchHref={watchHref} /></MinistryTimeZoneProvider>;
}
