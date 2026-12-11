import { notFound } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { communityLiveControlEnabled, getLiveControlRoom } from "@/server/community-live-control";
import { livePrayerCollectionEnabled } from "@/server/community-live-prayer";
import { AccessError } from "@/server/permissions";
import { pageSession } from "@/server/page-session";
import { LiveControlRoom, type ControlRoom } from "@/components/communities/live/live-control-room";

// Community Live control room (L5): community owners, admins and moderators only; everyone else gets the same not found. Behind the Live gates.
export default async function LiveControlRoomPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ event?: string }> }) {
  if (!communityLiveControlEnabled()) notFound();
  const session = await pageSession("personal"), { slug } = await params, { event } = await searchParams;
  const eventId = event && z.uuid().safeParse(event).success ? event : undefined;
  const room = await getLiveControlRoom(getDb(), session.user.id, slug, eventId).catch((error: unknown) => {
    if (error instanceof AccessError && error.status === 404) notFound();
    throw error;
  }) as ControlRoom;
  const selected = room.selectedEvent ?? room.activeEvent;
  return <div className="min-w-0 p-4 lg:p-6">
    <LiveControlRoom key={selected?.id ?? "none"} slug={slug} initial={room} prayer={livePrayerCollectionEnabled()}
      memberHref={`/communities/${encodeURIComponent(slug)}/live${selected ? `?event=${selected.id}` : ""}`} />
  </div>;
}
