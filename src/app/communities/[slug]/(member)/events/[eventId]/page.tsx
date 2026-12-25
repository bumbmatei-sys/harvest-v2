import { clockLocale } from "@/server/clock-locale";
import { eventCalendarLink } from "@/lib/site-address";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronLeft, NotebookPen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { getDb } from "@/db/client";
import { forumContext } from "@/server/community-forum";
import { getEvent } from "@/server/events";
import { communityReplay } from "@/server/community-extras";
import { AccessError } from "@/server/permissions";
import { EventReplay } from "@/components/communities/event-replay";
import { orNotFound, requireEvents, serverNow } from "@/server/event-page";
import { pageSession } from "@/server/page-session";
import { EventBadges } from "@/components/events/event-card";
import { EventActions } from "@/components/events/event-actions";
import { eventCheckInEnabled } from "@/lib/event-checkin/flag";
import { eventPhase, formatLongDay, formatTimeRange, type EventItem } from "@/lib/event-view";
import { withMemberRsvpWays } from "@/server/personal-rsvp";

// C14: one event. Anything the viewer may not see (a draft, a missing id, another ministry's event) is the same 404.
export default async function EventPage({ params }: { params: Promise<{ slug: string; eventId: string }> }) {
  requireEvents();
  const session = await pageSession("personal"), { slug, eventId } = await params;
  const ctx = await forumContext(getDb(), session.user.id, slug);
  if (!ctx) redirect(`/communities/${encodeURIComponent(slug)}`);
  const found = await orNotFound(getEvent(getDb(), session.user.id, ctx.tenantId, eventId)) as EventItem;
  const [{ event, way, registered }] = await withMemberRsvpWays(getDb(), session.user.id, ctx.tenantId, [found]);
  const t = await getTranslations("Events"), locale = await getLocale(), now = serverNow();
  // M20 (Eden 22): a past event's replay and recap; hosts add them. The read answers null before the event ends or when there is none.
  const ended = eventPhase(event, now) === "ended";
  const replay = ended ? await communityReplay(getDb(), session.user.id, ctx.slug, event.id).then((answer) => answer.replay, (error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  return <article className="min-w-0 space-y-6 p-4 lg:p-6" aria-labelledby="event-title">
    <Link href={`/communities/${ctx.slug}/events`} prefetch={false} className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" aria-hidden="true" />{t("title")}</Link>
    <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-4">
        <h2 id="event-title" className="text-2xl font-semibold break-words">{event.title}</h2>
        <EventBadges event={event} now={now} />
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-muted-foreground">{t("when")}</dt><dd className="font-medium">{formatLongDay(event.startsAt, event.timeZone, locale)}</dd><dd>{formatTimeRange(event, locale, await clockLocale(session.user.id))}</dd></div>
          {event.location && <div><dt className="text-muted-foreground">{t("where")}</dt><dd className="font-medium break-words" data-event-place="">{event.location}</dd></div>}
          {event.capacity !== null && <div><dt className="text-muted-foreground">{t("seats")}</dt><dd className="font-medium">{t("seatsTotal", { count: event.capacity })}</dd></div>}
        </dl>
        {ended && <EventReplay slug={ctx.slug} eventId={event.id} title={event.title} initial={replay} canEdit={ctx.canModerate} />}
        {event.description && <div className="space-y-1"><h3 className="text-base font-semibold">{t("about")}</h3><p className="whitespace-pre-line break-words">{event.description}</p></div>}
      </div>
      <div className="min-w-0 space-y-3"><EventActions tenantId={ctx.tenantId} initial={event} way={way} now={now} calendarHref={eventCalendarLink(ctx.tenantId, event.id)} passes={eventCheckInEnabled() && !registered} />
        {freeCatalogEnabled() && <Button asChild variant="outline" className="min-h-11 w-full"><Link href={`/account/notes/new?event=${event.id}`} prefetch={false} data-event-note=""><NotebookPen aria-hidden="true" />{t("addNote")}</Link></Button>}</div>
    </div>
  </article>;
}
