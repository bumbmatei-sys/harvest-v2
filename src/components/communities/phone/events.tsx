"use client";
/** The community Events screen from the founder's mockup (docs/design/communities-phone/community-reference.html): "Gather together", the Upcoming and Going chips, event cards and the event sheet.
 *  RSVP calls the existing events route (the same one the event page uses); nothing is paid or sent. Styles: community-phone.css. */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Empty, Ic, PhoneSheet } from "./ui";
import { PhoneSheet as SharedSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { sheetPrimary, sheetSecondary } from "@/components/personal/tool-screen";
import { PersonalRowList } from "@/components/personal/personal-row-list";
import { CalendarDays } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import type { Chip } from "@/components/discover/discover-chips";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/status-badge";
import type { EventState } from "@/lib/event-view";

export type PhoneEvent = { id: string; title: string; description: string; month: string; day: string; date: string; time: string; location: string | null; going: number | null; capacity: number | null;
  /** The list line: "Sunday · 11:00". */ when: string; /** The word for a cancelled event, shown as a red chip in the person's own list. */ cancelled?: string;
  rsvp: EventState | null; rsvpVersion: number; full: boolean; canClaimSeat: boolean; open: boolean;
  /** The free app lists events of several communities: each row then names its own ministry and community (otherwise the screen's). */ tenantId?: string; slug?: string; /** The event's page when it is not under a community (a public registration). */ href?: string; /** Answered through the public page, not the community RSVP. */ publicRsvp?: { handle: string; slug: string } };

/** The community screens keep their mockup sheet; the person's own Events tab uses the shared phone sheet (centred title, round X), like its other drawers. */
function EventSheet({ shared, open, onClose, title, closeLabel, children }: { shared: boolean; open: boolean; onClose: () => void; title: string; closeLabel: string; children: React.ReactNode }) {
  const change = (next: boolean) => { if (!next) onClose(); };
  if (!shared) return <PhoneSheet open={open} onOpenChange={change} title={title} closeLabel={closeLabel}>{children}</PhoneSheet>;
  return <SharedSheet open={open} onOpenChange={change}><PhoneSheetContent title={title} closeLabel={closeLabel}><div className="cp">{children}</div></PhoneSheetContent></SharedSheet>;
}

function Info({ icon, children }: { icon: "clock" | "map" | "people" | "calendar"; children: React.ReactNode }) { return <div className="cp-info"><Ic name={icon} />{children}</div>; }

export function EventsScreen({ tenantId, slug, events, menu, bare = false, emptyAction, emptyText, listTitle, chips }: { tenantId?: string; slug?: string; events: PhoneEvent[]; /** The free app's Events tab: no heading or chips (the tabs above are the filter), the list as given. */ bare?: boolean; emptyText?: string; /** The one next step under an empty list. */ emptyAction?: React.ReactNode; /** The free app tab: its name and view chips. */ listTitle?: string; chips?: { label: string; chips: Chip[] }; /** The existing views menu (Upcoming, Past, Month, Calendar sync); it moves into the shared section dropdown when that lands. */ menu?: React.ReactNode }) {
  const t = useTranslations("CommunityPhone.events"), router = useRouter();
  const [filter, setFilter] = React.useState<"upcoming" | "going">("upcoming"), [open, setOpen] = React.useState<string | null>(null), [busy, setBusy] = React.useState<string | null>(null);
  const [state, setState] = React.useState(() => Object.fromEntries(events.map((event) => [event.id, { rsvp: event.rsvp, version: event.rsvpVersion, going: event.going }])));
  // The screen stays mounted when the view changes and on refresh, so a newly listed event has no entry yet: its own values stand.
  const own = (event: PhoneEvent) => state[event.id] ?? { rsvp: event.rsvp, version: event.rsvpVersion, going: event.going };
  const going = events.filter((event) => own(event).rsvp === "going"), shown = filter === "going" ? going : events;
  const current = events.find((event) => event.id === open) ?? null;

  async function respond(event: PhoneEvent, next: EventState) {
    setBusy(event.id);
    if (event.publicRsvp) {
      const answer = await fetch(`/l/${event.publicRsvp.handle}/events/${event.publicRsvp.slug}/rsvp`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state: next }) }).catch(() => null);
      setBusy(null);
      const outcome = answer?.ok ? (await answer.json().catch(() => null) as { outcome?: string } | null)?.outcome : undefined;
      if (outcome !== "ok") { notify.error(t(outcome === "full" ? "full" : "failed")); router.refresh(); return; }
      setState((all) => {
        const before = all[event.id] ?? own(event);
        // The count moves with the answer at once, as it does after a community RSVP.
        const change = Number(next === "going") - Number(before.rsvp === "going");
        return { ...all, [event.id]: { ...before, rsvp: next, going: before.going === null ? null : before.going + change } };
      });
      notify.success(t(next === "going" ? "youGoing" : "cancelled"));
      router.refresh();
      return;
    }
    const response = await fetch(`/api/workspaces/${event.tenantId ?? tenantId}/events/${event.id}/rsvp`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state: next, expectedVersion: own(event).version }) }).catch(() => null);
    setBusy(null);
    // The event changed elsewhere: forget what this screen held for it, so the refreshed values are the ones sent next.
    const forget = () => setState((all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== event.id)));
    if (!response?.ok) { notify.error(t("failed")); forget(); router.refresh(); return; }
    const data = await response.json().catch(() => null) as { outcome?: string; event?: { rsvp: EventState | null; rsvpVersion: number; capacity: number | null; available: number | null } } | null;
    if (data?.outcome === "full" || !data?.event) { notify.error(t("full")); forget(); router.refresh(); return; }
    const updated = data.event;
    setState((all) => ({ ...all, [event.id]: { rsvp: updated.rsvp, version: updated.rsvpVersion, going: updated.capacity !== null && updated.available !== null ? updated.capacity - updated.available : (all[event.id] ?? own(event)).going } }));
    notify.success(t(next === "going" ? "youGoing" : next === "waitlisted" ? "waitlisted" : "cancelled"));
    router.refresh();
  }
  const action = (event: PhoneEvent, className?: string, /** The personal drawer's own main button. */ main = false) => {
    if (!event.open) return null;
    const mine = own(event).rsvp, isGoing = mine === "going", waiting = mine === "waitlisted";
    if (event.publicRsvp && event.full && !isGoing) return null;
    const next: EventState = isGoing || waiting ? "not_going" : event.full ? "waitlisted" : "going";
    return <button type="button" className={main ? cn(isGoing || waiting ? cn(sheetSecondary, "border bg-card") : sheetPrimary, "mt-3.5 flex items-center justify-center gap-2 disabled:opacity-40") : cn("cp-btn", isGoing || waiting ? "cp-secondary" : "cp-primary", className)} disabled={busy === event.id} aria-pressed={isGoing}
      onClick={() => void respond(event, next)}>{isGoing ? <><Ic name="check" />{t("goingButton")}</> : waiting ? t("waitlistedButton") : event.full ? t("joinWaitlist") : t("rsvp")}</button>;
  };
  const count = (event: PhoneEvent) => own(event).going;

  return <>
    {!bare && <div className="cp-between"><div><h1 className="cp-h1">{t("title")}</h1><p className="cp-sub">{t("subtitle")}</p></div>{menu}</div>}
    {!bare && <div className="cp-scroll" role="group" aria-label={t("filter")}>{(["upcoming", "going"] as const).map((key) =>
      <button key={key} type="button" className={cn("cp-btn cp-chip", filter === key && "cp-active")} aria-pressed={filter === key} onClick={() => setFilter(key)}>{key === "going" ? t("goingChip", { count: going.length }) : t("upcoming")}</button>)}</div>}
    {bare ? <PersonalRowList rows={shown.map((event) => ({ id: event.id, title: event.title, subtitle: event.when, badge: event.cancelled ? <StatusBadge tone="danger" label={event.cancelled} /> : undefined, keywords: event.location ?? "", onOpen: () => setOpen(event.id) }))}
      app="events" title={listTitle ?? t("title")} chips={chips} more={[{ id: "calendar", label: t("myCalendar"), icon: CalendarDays, href: "/account/calendar" }]} placeholder={t("searchPlaceholder")} searchLabel={t("search")} empty={<EmptyState illustration="emptyEvents" title={emptyText ?? t("none")} action={emptyAction} />} noMatch={<EmptyState icon={CalendarDays} size="compact" title={t("noMatch")} />} /> : <>
    {shown.map((event) => <div key={event.id} className="cp-card cp-pad" data-phone-event="">
      <button type="button" className="cp-btn cp-row cp-left" onClick={() => setOpen(event.id)} aria-label={t("open", { title: event.title })}>
        <span className="cp-date" aria-hidden="true"><span>{event.month}</span>{event.day}</span>
        <span><h2 className="cp-h2" style={{ fontSize: 16 }}>{event.title}</h2><small className="cp-small">{event.date}</small></span>
      </button>
      <Info icon="clock">{event.time}</Info>
      {event.location && <Info icon="map">{event.location}</Info>}
      {event.capacity !== null && count(event) !== null && <><Info icon="people">{t("goingCount", { count: count(event) ?? 0, places: event.capacity })}</Info>
        <div className="cp-progress" role="progressbar" aria-label={t("capacity")} aria-valuemin={0} aria-valuemax={event.capacity} aria-valuenow={Math.min(event.capacity, count(event) ?? 0)}><div style={{ width: `${Math.min(100, ((count(event) ?? 0) / event.capacity) * 100)}%` }} /></div></>}
      <div className="cp-between" style={{ marginTop: 17 }}>
        <button type="button" className="cp-btn cp-link" onClick={() => setOpen(event.id)}>{t("viewDetails")}<Ic name="right" /></button>
        {action(event)}
      </div>
    </div>)}
    </>}
    {!bare && shown.length === 0 && (filter === "going" ? <Empty icon="calendar" title={t("noRsvps")} desc={t("noRsvpsBody")} /> : <Empty icon="calendar" title={t("none")} desc={t("noneBody")} />)}
    <EventSheet shared={bare} open={current !== null} onClose={() => setOpen(null)} title={t("details")} closeLabel={t("close")}>
      {current && <>
        <div className="cp-row"><span className="cp-date" aria-hidden="true"><span>{current.month}</span>{current.day}</span><h2 className="cp-h2">{current.title}</h2></div>
        <Info icon="calendar">{current.date}</Info><Info icon="clock">{current.time}</Info>
        {current.location && <Info icon="map">{current.location}</Info>}
        {current.capacity !== null && count(current) !== null && <Info icon="people">{t("attending", { count: count(current) ?? 0, places: current.capacity })}</Info>}
        {current.description && <div className="cp-rule"><h3 className="cp-h3">{t("about")}</h3><p className="cp-p">{current.description}</p></div>}
        {action(current, "cp-full", bare)}
        {(current.href || current.slug || slug) && <Link href={current.href ?? `/communities/${encodeURIComponent(current.slug || slug || "")}/events/${current.id}`} prefetch={false} className={bare ? cn(sheetSecondary, "mt-2.5 flex items-center justify-center border no-underline") : "cp-btn cp-secondary cp-full"}>{t("fullPage")}</Link>}
      </>}
    </EventSheet>
  </>;
}
