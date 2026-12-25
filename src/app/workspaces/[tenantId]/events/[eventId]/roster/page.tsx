import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { getEvent, eventRoster } from "@/server/events";
import { listCommunities, listCommunityMembers } from "@/server/communities";
import { orNotFound, requireEvents } from "@/server/event-page";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { RosterTable } from "@/components/events/roster-table";
import { ShareEvent } from "@/components/events/share-event";
import { BuilderHeader } from "@/components/builder/builder-phone";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { bioLink } from "@/lib/site-address";
import { ministryIdentity } from "@/server/link-in-bio";
import { getEventPublicPage } from "@/server/public-events";
import { RosterTabs } from "@/components/events/check-in/roster-tabs";
import { eventCheckInEnabled } from "@/lib/event-checkin/flag";
import type { EventItem } from "@/lib/event-view";

type Props = { params: Promise<{ tenantId: string; eventId: string }>; searchParams: Promise<{ after?: string; view?: string }> };

// C14: who responded, for owners and admins. The server returns ids, responses and whether the seat is still valid; names come from the communities' member lists.
export default async function EventRosterPage({ params, searchParams }: Props) {
  requireEvents();
  const session = await pageSession(), { tenantId, eventId } = await params, { after, view } = await searchParams;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), workspace = await getWorkspace(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "communities:manage")) return <AccessState />;
  const event = await orNotFound(getEvent(db, session.user.id, tenantId, eventId)) as EventItem;
  const entries = await orNotFound(eventRoster(db, session.user.id, tenantId, eventId, after && after.length <= 255 ? after : null));
  const names = new Map<string, string>();
  for (const community of await listCommunities(db, session.user.id, tenantId)) for (const member of await listCommunityMembers(db, session.user.id, tenantId, community.id)) if (member.name.trim()) names.set(member.userId, member.name);
  const t = await getTranslations("Events"), back = `/workspaces/${tenantId}/events/${eventId}`;
  const next = entries.length === 100 ? `${back}/roster?after=${encodeURIComponent(entries[99].userId)}` : null;
  // The event's public address, when it is listed on a published ministry page.
  const listed = await getEventPublicPage(db, session.user.id, tenantId, eventId).catch(() => null);
  const bio = listed?.listed && listed.slug ? await ministryIdentity(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  const url = event.status === "published" && listed?.slug && bio?.status === "published" ? `${bioLink(bio.handle)}/events/${encodeURIComponent(listed.slug)}` : null;
  const table = <RosterTable entries={entries.map((entry) => ({ ...entry, name: names.get(entry.userId) ?? "" }))} next={next}
    share={event.status === "published" ? <ShareEvent url={url} listHref={`${back}/edit?do=share`} title={event.title} /> : undefined} />;
  return <div className="min-w-0 space-y-4" data-builder-screen="" data-tablet-screen="editor">
    {/* Phone: the shared band, the title in the middle and the event under it. */}
    <div className="contents lg:hidden"><BuilderHeader title={t("rosterTitle")} savedNote={event.title} backHref={back} /></div>
    <header className="hidden items-center gap-3 lg:flex">
      <PhoneRoundButton asChild label={t("rosterBack")}><Link href={back} prefetch={false}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></Link></PhoneRoundButton>
      <div className="min-w-0">
        {/* The list shell hides every h1 on a phone, so the title people see sits beside the one screen readers read. */}
        <h1 className="sr-only">{t("rosterTitle")}</h1>
        <p aria-hidden="true" data-phone-keep="" className="truncate text-lg font-bold tracking-tight">{t("rosterTitle")}</p>
        <p data-phone-keep="" className="truncate text-xs text-muted-foreground">{event.title}</p>
      </div>
    </header>
    {/* Check-in (off until its server part is merged and HARVEST_EVENT_CHECKINS=1): a second tab beside the responses. */}
    {eventCheckInEnabled()
      ? <RosterTabs initial={view === "check-in" ? "check-in" : "responses"} tenantId={tenantId} eventId={eventId} userId={session.user.id} responses={table} />
      : table}
  </div>;
}
