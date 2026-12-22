import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { listEvents } from "@/server/events";
import { orNotFound, requireEvents, serverNow, upcomingRange } from "@/server/event-page";
import { AccessError, can } from "@/server/permissions";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { Button } from "@/components/ui/button";
import { EventsBoard } from "@/components/events/events-board";
import { EventsPhoneMenu } from "@/components/events/events-phone-menu";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { dateKey, monthKey, parseDate, parseEventsFilter, parseEventsView, parseMonth, pastRange, viewRange, type EventItem } from "@/lib/event-view";

type Props = { params: Promise<{ tenantId: string }>; searchParams: Promise<{ view?: string; month?: string; date?: string; filter?: string }> };

// C14: the ministry's events for owners and admins, drafts included. Members see events in their communities instead.
// Phones (Harvest Mobile M6, founder approval 10 Dec 2026): the phone list header (search with + and More, chips Upcoming / Drafts / Past, count).
// `filter` only narrows the list view; the desktop list shows every upcoming event as before.
export default async function WorkspaceEventsPage({ params, searchParams }: Props) {
  requireEvents();
  const t = await getTranslations("Events"), session = await pageSession(), { tenantId } = await params, query = await searchParams;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "communities:manage")) return <AccessState />;
  const now = serverNow(), view = parseEventsView(query.view), month = parseMonth(query.month, new Date(now)), date = parseDate(query.date, new Date(now));
  const filter = view === "list" ? parseEventsFilter(query.filter) : "upcoming";
  // The unified phone lists everything until a filter is picked from ••• (chips All / Recent); desktop and the earlier menu keep Upcoming.
  const all = view === "list" && !query.filter && unifiedNavEnabled();
  const events = await orNotFound(listEvents(getDb(), session.user.id, tenantId, viewRange(view, month, date) ?? (filter === "past" ? pastRange(now) : upcomingRange(now)))) as EventItem[];
  // Eden 24: with nothing coming up, the phone list shows the latest past events under the empty state.
  const past = all || (view === "list" && filter === "upcoming" && events.length === 0) ? await orNotFound(listEvents(getDb(), session.user.id, tenantId, pastRange(now))) as EventItem[] : [];
  const base = `/workspaces/${tenantId}/events`;
  const create = <Button asChild className="min-h-11"><Link href={`${base}/new`} prefetch={false}><Plus aria-hidden="true" />{t("newEvent")}</Link></Button>;
  return <PhoneListHead className="min-w-0 space-y-6">
    <div {...phoneListFlat} className="flex flex-wrap items-end justify-between gap-3">
      <div {...phoneListFlat}><h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1></div>
      <div data-density="compact" data-list-actions {...phoneListSlot("actions")} className="flex shrink-0 items-center gap-1 lg:gap-2">
        <div className="max-lg:hidden">{create}</div>
        <EventsPhoneMenu base={base} month={monthKey(month)} date={dateKey(date)} filter={view !== "list" || all ? undefined : filter} />
        <PhoneRoundButton asChild label={t("newEvent")} data-list-add className="lg:hidden"><Link href={`${base}/new`} prefetch={false}><Plus aria-hidden="true" className="size-5" /></Link></PhoneRoundButton>
      </div>
    </div>
    <EventsBoard events={events} view={view} month={monthKey(month)} date={dateKey(date)} base={base} detail={base} now={now} manage emptyAction={create}
      phone={{ filter: all ? "all" : filter, past }} />
  </PhoneListHead>;
}
