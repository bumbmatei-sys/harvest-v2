import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { eventJoinLink, getEvent } from "@/server/events";
import { getEventPublicPage } from "@/server/public-events";
import { orNotFound, requireEvents } from "@/server/event-page";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { EventBuilder } from "@/components/events/event-builder";
import { eventNextSteps } from "@/server/event-next-steps";
import { fieldsOf } from "@/lib/event-form";
import type { EventItem } from "@/lib/event-view";

// Edit one event on one screen. The join link is read back with the manager preview, which the server only answers for owners and admins.
type Props = { params: Promise<{ tenantId: string; eventId: string }>; searchParams?: Promise<{ do?: string }> };

export default async function EditEventPage({ params, searchParams }: Props) {
  requireEvents();
  const session = await pageSession(), { tenantId, eventId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), workspace = await getWorkspace(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "communities:manage")) return <AccessState />;
  const event = await orNotFound(getEvent(db, session.user.id, tenantId, eventId)) as EventItem;
  const link = await eventJoinLink(db, session.user.id, tenantId, eventId, true).catch((error: unknown) => { if (error instanceof AccessError && error.status === 404) return null; throw error; });
  const page = await getEventPublicPage(db, session.user.id, tenantId, eventId);
  const list = `/workspaces/${tenantId}/events`, intent = (await searchParams)?.do;
  const nextSteps = await eventNextSteps(workspace.role, tenantId, event);
  return <EventBuilder nextSteps={nextSteps} tenantId={tenantId} ministry={{ name: workspace.name, logoUrl: null }} eventId={eventId} initial={event} initialFields={fieldsOf(event, link?.url ?? "")} initialPage={page}
    listHref={list} rosterHref={`${list}/${eventId}/roster`} teamHref={`${list}/${eventId}`}
    intent={intent === "cancel" || intent === "end" || intent === "share" ? intent : undefined} />;
}
