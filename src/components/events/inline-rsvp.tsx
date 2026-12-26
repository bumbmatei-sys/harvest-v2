"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { EarlyTap } from "@/components/early-tap";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useCrmRequest } from "@/components/crm/request";
import { useHydrated } from "@/hooks/use-hydrated";
import type { EventItem, EventState } from "@/lib/event-view";

type RsvpResult = { outcome: "ok"; event: EventItem } | { outcome: "full" };

/**
 * Going / Not going under an upcoming event in the free app's Events list, through the same RSVP route as the event page. A full event says so: its
 * waitlist is joined on the event page, which owns the waitlist rules.
 */
export function InlineRsvp({ tenantId, event, publicRsvp }: { tenantId: string; event: EventItem;
  /** Answer through the event's public page: the person is in no community that admits them to it. */ publicRsvp?: { handle: string; slug: string } }) {
  const t = useTranslations("Events"), request = useCrmRequest(), router = useRouter(), ready = useHydrated();
  const [current, setCurrent] = useState(event), [busy, setBusy] = useState<EventState | null>(null), [error, setError] = useState("");
  if (current.capacity !== null && current.available === 0 && current.rsvp !== "going") return <p role="status" className="basis-full py-2 pe-3 text-end text-sm text-muted-foreground">{t("fullNotice")}</p>;
  async function respond(state: EventState) {
    setBusy(state); setError("");
    if (publicRsvp) {
      const answer = await request<{ outcome: "ok" | "full" }>(`/l/${publicRsvp.handle}/events/${publicRsvp.slug}/rsvp`, { method: "PUT", body: { state } });
      setBusy(null);
      if (!answer.ok) { setError(answer.error); return; }
      if (answer.data.outcome === "ok") setCurrent((value) => ({ ...value, rsvp: state })); else setError(t("fullNotice"));
      router.refresh();
      return;
    }
    const result = await request<RsvpResult>(`/api/workspaces/${tenantId}/events/${current.id}/rsvp`, { method: "PUT", body: { state, expectedVersion: current.rsvpVersion } });
    setBusy(null);
    if (!result.ok) { setError(result.error); return; }
    if (result.data.outcome === "full") { setError(t("fullNotice")); router.refresh(); return; }
    setCurrent(result.data.event); router.refresh();
  }
  // Giving up a seat at a full event may not be undone, so that one is not replayed from an early tap: it waits visibly.
  const choice = (state: EventState, label: string) => {
    const leaving = state === "not_going" && current.rsvp === "going" && current.capacity !== null && current.available === 0;
    const button = <Button type="button" variant={current.rsvp === state ? "default" : "outline"} size="sm" className="min-h-11 rounded-full" disabled={leaving && !ready} aria-busy={(leaving && !ready) || undefined}
    aria-pressed={current.rsvp === state} aria-disabled={busy !== null || undefined} onClick={() => { if (busy === null && current.rsvp !== state) void respond(state); }}>
    {(busy === state || (leaving && !ready)) && <Spinner decorative size="sm" />}{label}</Button>;
    return leaving ? button : <EarlyTap key={state}>{button}</EarlyTap>;
  };
  return <div role="group" aria-label={t("yourResponse")} className="flex flex-wrap justify-end gap-2 py-2 pe-3">
    {choice("going", t("going"))}{choice("not_going", t("notGoing"))}
    {error && <p role="alert" className="basis-full text-sm text-destructive">{error}</p>}
  </div>;
}
