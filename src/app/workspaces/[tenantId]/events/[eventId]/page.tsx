import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { eventRoster, getEvent } from "@/server/events";
import { orNotFound, requireEvents } from "@/server/event-page";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { eventNextSteps } from "@/server/event-next-steps";
import { EventTeam } from "@/components/events/event-team";
import { EventServices } from "@/components/services/event-services";
import { servicesForEvent } from "@/server/services";
import { eventCheckInEnabled } from "@/lib/event-checkin/flag";
import type { EventItem } from "@/lib/event-view";
import EditEventPage from "./edit/page";

type Props = { params: Promise<{ tenantId: string; eventId: string }> };

// A draft opens in its editor; a published or cancelled event has its page for the team: who is coming, check-in and the dates.
export default async function EventPage({ params }: Props) {
  requireEvents();
  const session = await pageSession(), { tenantId, eventId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), workspace = await getWorkspace(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "communities:manage")) return <AccessState />;
  const event = await orNotFound(getEvent(db, session.user.id, tenantId, eventId)) as EventItem;
  if (event.status === "draft") return <EditEventPage params={params} />;
  let going = 0;
  if (!event.series) {
    for (let after: string | null = null;;) {
      const entries: Awaited<ReturnType<typeof eventRoster>> = await eventRoster(db, session.user.id, tenantId, eventId, after);
      going += entries.filter((entry) => entry.state === "going").length;
      if (entries.length < 100) break;
      after = entries[99].userId;
    }
  }
  const nextSteps = await eventNextSteps(workspace.role, tenantId, event);
  return <EventTeam nextSteps={nextSteps} tenantId={tenantId} event={event} going={going} listHref={`/workspaces/${tenantId}/events`} checkIn={eventCheckInEnabled()}
    after={<EventServices tenantId={tenantId} zone={event.timeZone} services={await servicesForEvent(db, session.user.id, tenantId, eventId)} />} />;
}
