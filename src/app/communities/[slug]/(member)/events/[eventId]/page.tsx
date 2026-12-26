import { eventCalendarLink } from "@/lib/site-address";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { NotebookPen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { getDb } from "@/db/client";
import { forumContext } from "@/server/community-forum";
import { getEvent, listComingEvents } from "@/server/events";
import { communityReplay } from "@/server/community-extras";
import { AccessError } from "@/server/permissions";
import { EventReplay } from "@/components/communities/event-replay";
import { orNotFound, requireEvents, serverNow } from "@/server/event-page";
import { pageSession } from "@/server/page-session";
import { EventBadges } from "@/components/events/event-card";
import { CommunityEvent } from "@/components/communities/community-event";
import { getPublicCommunity } from "@/server/community-joining";
import { EventActions } from "@/components/events/event-actions";
import { eventCheckInEnabled } from "@/lib/event-checkin/flag";
import { eventPhase, type EventItem } from "@/lib/event-view";
import { withMemberRsvpWays } from "@/server/personal-rsvp";

// C14: one event. Anything the viewer may not see (a draft, a missing id, another ministry's event) is the same 404.
export default async function EventPage({ params }: { params: Promise<{ slug: string; eventId: string }> }) {
  requireEvents();
  const session = await pageSession("personal"), { slug, eventId } = await params;
  const ctx = await forumContext(getDb(), session.user.id, slug);
  if (!ctx) redirect(`/communities/${encodeURIComponent(slug)}`);
  const found = await orNotFound(getEvent(getDb(), session.user.id, ctx.tenantId, eventId)) as EventItem;
  const [{ event, way, registered }] = await withMemberRsvpWays(getDb(), session.user.id, ctx.tenantId, [found]);
  const t = await getTranslations("Events"), now = serverNow();
  // M20 (Eden 22): a past event's replay and recap; hosts add them. The read answers null before the event ends or when there is none.
  const ended = eventPhase(event, now) === "ended";
  const replay = ended ? await communityReplay(getDb(), session.user.id, ctx.slug, event.id).then((answer) => answer.replay, (error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  // The host line names the ministry; a community without a public page names itself.
  const ministry = (await getPublicCommunity(getDb(), ctx.slug).catch(() => null))?.hostName ?? ctx.name;
  // A repeating event shows its other dates: the ones of the same series this member can see, from today on.
  const coming = event.series ? (await listComingEvents(getDb(), session.user.id, ctx.tenantId, now) as EventItem[]).filter((date) => date.series?.root === event.series!.root) : [];
  const dates = (coming.some((date) => date.id === event.id) || !event.series ? coming : [event, ...coming]).toSorted((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .map((date) => ({ key: date.id, startsAt: date.startsAt, cancelled: date.status === "cancelled", current: date.id === event.id, href: date.status === "cancelled" ? undefined : `/communities/${ctx.slug}/events/${date.id}` }));
  return <CommunityEvent dates={dates} event={event} tenantId={ctx.tenantId} back={`/communities/${ctx.slug}/events`} ministry={ministry} calendarHref={eventCalendarLink(ctx.tenantId, event.id)} ended={ended}>
    <EventBadges event={event} now={now} />
    <EventActions drawn tenantId={ctx.tenantId} initial={event} way={way} now={now} calendarHref={eventCalendarLink(ctx.tenantId, event.id)} passes={eventCheckInEnabled() && !registered} />
    {ended && <EventReplay slug={ctx.slug} eventId={event.id} title={event.title} initial={replay} canEdit={ctx.canModerate} />}
    {freeCatalogEnabled() && <Button asChild variant="ghost" className="min-h-11 w-full rounded-full"><Link href={`/account/notes/new?event=${event.id}`} prefetch={false} data-event-note=""><NotebookPen aria-hidden="true" />{t("addNote")}</Link></Button>}
  </CommunityEvent>;
}
