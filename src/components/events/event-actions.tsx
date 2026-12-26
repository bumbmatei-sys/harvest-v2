"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CalendarPlus, Check, Video } from "lucide-react";
import { EarlyTap } from "@/components/early-tap";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useHydrated } from "@/hooks/use-hydrated";
import { useCrmRequest } from "@/components/crm/request";
import { PassButton } from "@/components/events/check-in/pass-dialog";
import { cn } from "@/lib/utils";
import type { RsvpWay } from "@/server/personal-rsvp";
import { eventPhase, mayAskForJoinLink, type EventItem, type EventState } from "@/lib/event-view";

type RsvpResult = { outcome: "ok"; event: EventItem } | { outcome: "full" };

/**
 * Response controls on the event page: Going, Not going, waitlist join and an explicit seat claim, the calendar file and the join link.
 * Everything shown follows the event the server returned; the join link is requested only on a click and kept in memory, and the
 * server decides whether the window is open (an answer of "not found" is shown as unavailable, never as a reason).
 */
export function EventActions({ tenantId, initial, now, calendarHref, passes = false, way = { kind: "community" }, drawn = false }: { tenantId: string; initial: EventItem; now: number; calendarHref: string; passes?: boolean;
  /** How this person can answer (see `withRsvpWays`); null hides the answer buttons. */ way?: RsvpWay;
  /** As on the drawn visitor page: two large round answers, Going first in blue; the page's date row holds the calendar file. */ drawn?: boolean }) {
  const t = useTranslations("Events"), request = useCrmRequest(), router = useRouter();
  const ready = useHydrated();
  const [event, setEvent] = useState(initial), [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState(""), [stale, setStale] = useState(false), [notice, setNotice] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const base = `/api/workspaces/${tenantId}/events/${event.id}`, phase = eventPhase(event, now), open = phase === "upcoming" || phase === "live";
  const full = event.capacity !== null && event.available === 0, before = phase === "upcoming";

  async function respond(state: EventState) {
    setBusy(state); setError(""); setNotice(""); setStale(false);
    if (way?.kind === "public") {
      const answer = await request<{ outcome: "ok" | "full" }>(`/l/${way.handle}/events/${way.slug}/rsvp`, { method: "PUT", body: { state } });
      setBusy(null);
      if (!answer.ok) { setError(answer.error); return; }
      if (answer.data.outcome === "full") setError(t("fullNotice"));
      else { setEvent((value) => ({ ...value, rsvp: state })); setNotice(t(`notices.${state}`)); }
      router.refresh();
      return;
    }
    const result = await request<RsvpResult>(`${base}/rsvp`, { method: "PUT", body: { state, expectedVersion: event.rsvpVersion } });
    setBusy(null);
    if (!result.ok) { setError(result.error); setStale(result.status === 409); return; }
    if (result.data.outcome === "full") { setError(t("fullNotice")); router.refresh(); return; }
    setEvent(result.data.event); setNotice(t(`notices.${state}`));
    router.refresh();
  }
  async function join() {
    setBusy("join"); setError(""); setNotice("");
    const result = await request<{ url: string }>(`${base}/join`, { method: "POST" });
    setBusy(null);
    if (result.ok) setLink(result.data.url); else { setLink(null); setError(t("joinUnavailable")); }
  }

  // Quiet until answered; the chosen answer is filled and ticked. Only claiming a held seat calls for attention before that.
  // An answer can safely happen once, so an early tap is kept. Leaving the waitlist, or giving up a seat at a full event, may not be undone: those
  // wait visibly instead.
  const choice = (state: EventState, label: string, primary = false) => {
    const leaving = state === "not_going" && (event.rsvp === "waitlisted" || (event.rsvp === "going" && full));
    const main = event.rsvp === state || primary || (drawn && event.rsvp === null && state !== "not_going");
    const button = <Button type="button" variant={main ? "default" : "outline"} {...(drawn ? { "data-accent-action": "", "data-round": "" } : {})} className={drawn ? cn("min-h-12 flex-1 rounded-full text-base font-semibold", !main && "border-transparent bg-card shadow-soft") : "min-h-11 flex-1 sm:flex-none"} disabled={leaving && !ready} aria-busy={(leaving && !ready) || undefined}
      aria-pressed={event.rsvp === state} aria-disabled={busy !== null || undefined} onClick={() => { if (busy === null && event.rsvp !== state) void respond(state); }}>
      {busy === state || (leaving && !ready) ? <Spinner decorative size="sm" /> : event.rsvp === state && <Check aria-hidden="true" />}{label}</Button>;
    return leaving ? button : <EarlyTap key={state}>{button}</EarlyTap>;
  };

  return <div className="space-y-4">
    {phase === "cancelled" && <Alert role="status"><AlertDescription>{t("cancelledNotice")}</AlertDescription></Alert>}
    {phase === "ended" && <Alert role="status"><AlertDescription>{t("endedNotice")}</AlertDescription></Alert>}
    {error && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{error}
      {stale && <Button type="button" variant="outline" className="min-h-11" onClick={() => location.reload()}>{t("reload")}</Button>}</AlertDescription></Alert>}
    {open && way && !(way.kind === "public" && full && event.rsvp !== "going") && <div className="space-y-3" role="group" aria-label={t("yourResponse")}>
      <div className="flex flex-wrap gap-2">
        {event.rsvp === "waitlisted" ? <>
          {event.canClaimSeat && choice("going", t("claimSeat"), true)}
          {choice("not_going", t("leaveWaitlist"))}
        </> : <>
          {full && before && event.rsvp !== "going" ? choice("waitlisted", t("joinWaitlist")) : choice("going", t("going"))}
          {choice("not_going", t("notGoing"))}
        </>}
      </div>
      {event.rsvp === "waitlisted" && !event.canClaimSeat && <p className="text-sm text-muted-foreground">{t("waitlistWaiting")}</p>}
    </div>}
    <p role="status" aria-live="polite" className={notice ? "text-sm" : "sr-only"}>{notice}</p>
    <div className="flex flex-wrap gap-2">
      {open && !drawn && <Button asChild variant="outline" className="min-h-11"><a href={calendarHref} download><CalendarPlus aria-hidden="true" />{t("addToCalendar")}</a></Button>}
      {passes && way?.kind === "community" && open && event.rsvp === "going" && <PassButton tenantId={tenantId} eventId={event.id} title={event.title} timeZone={event.timeZone} />}
      {event.rsvp === "going" && mayAskForJoinLink(event, now) && <Button type="button" variant="outline" className="min-h-11" aria-disabled={busy !== null || undefined} onClick={() => { if (busy === null) void join(); }}>
        {busy === "join" ? <Spinner decorative size="sm" /> : <Video aria-hidden="true" />}{t("joinOnline")}</Button>}
    </div>
    {link && <Button asChild className="min-h-11"><a href={link} target="_blank" rel="noopener noreferrer">{t("openMeeting")}</a></Button>}
  </div>;
}
