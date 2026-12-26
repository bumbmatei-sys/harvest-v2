import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { orNotFound, requireEvents, serverNow } from "@/server/event-page";
import { eventJoinLink, getEvent } from "@/server/events";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { timeZoneOrDefault } from "@/lib/time-zone";
import { AccessState } from "@/components/access-state";
import { EventBuilder } from "@/components/events/event-builder";
import { duplicateFields, emptyFields } from "@/lib/event-form";
import type { EventItem } from "@/lib/event-view";
import { pageTitle } from "@/lib/page-title";

export async function generateMetadata() { return { title: await pageTitle("newEvent") }; }

// C14: a new event. The id is made here so that a retried save is the same event, not a second one.
export default async function NewEventPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ title?: string; from?: string }> }) {
  requireEvents();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "communities:manage")) return <AccessState />;
  // ?title= is the name first-run onboarding carries here; it fills the title field and nothing else.
  const now = serverNow(), query = await searchParams, title = (query.title ?? "").trim().slice(0, 200);
  let fields = { ...emptyFields(timeZoneOrDefault(workspace.timeZone), new Date(now)), title }, copiedJoinLink: string | undefined;
  // ?from= is Duplicate: the other event's details with a new date and time (the cover and replies are not copied).
  if (uuidInput.safeParse(query.from).success) {
    const source = await orNotFound(getEvent(getDb(), session.user.id, tenantId, query.from!)) as EventItem;
    const link = await eventJoinLink(getDb(), session.user.id, tenantId, source.id, true).catch((error: unknown) => { if (error instanceof AccessError && error.status === 404) return null; throw error; });
    fields = duplicateFields(source, link?.url ?? "", new Date(now));
    copiedJoinLink = link?.url;
  }
  const list = `/workspaces/${tenantId}/events`, id = randomUUID();
  return <EventBuilder tenantId={tenantId} ministry={{ name: workspace.name, logoUrl: null }} eventId={id} initial={null} initialFields={fields} initialPage={null}
    listHref={list} rosterHref={null} teamHref={`${list}/${id}`} copiedJoinLink={copiedJoinLink} />;
}
