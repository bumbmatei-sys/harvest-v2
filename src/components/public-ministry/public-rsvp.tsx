"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { tapArea } from "@/lib/tap-area";
import { cn } from "@/lib/utils";
import { request } from "@/hooks/use-request";
import { Clock } from "lucide-react";
import { JoinOnline } from "@/components/events/join-online";
import { AppTile } from "@/components/phone-nav/app-dock";

export type Answer = "going" | "not_going" | "waitlisted";
/**
 * RSVP on a public event. A signed-out visitor is sent to sign in and back to the event; a signed-in one answers through the ministry's existing RSVP rules
 * (members only). Nothing is sent to anyone.
 */
export function PublicRsvp({ handle, slug, signedIn, signInHref, repeats = false, dock = false, waitlist = false, full = false, online = false, onAnswer, changing = false, calendar, suggested }: { /** An answer made ready by the link that opened the page; it is given only by pressing it. */ suggested?: "going" | "not_going"; /** Told the person's answer; the page then heads its card with it and only shows the answer buttons while it is being changed. */ onAnswer?: (answer: Answer | null, /** The person just gave it, which ends a change; a re-read does not. */ chosen?: boolean) => void; changing?: boolean; calendar?: React.ReactNode; /** A full event keeps a waiting list. */ waitlist?: boolean; full?: boolean; online?: boolean; handle: string; slug: string; signedIn: boolean; signInHref: string; /** More dates can be answered at once. */ repeats?: boolean; /** On a phone the answer buttons stay at the bottom of the screen, above the home bar. */ dock?: boolean }) {
  const t = useTranslations("PublicMinistry");
  const [isFull, setFull] = useState(full);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(""), [shownByButton, setShownByButton] = useState(false), [answered, setAnswered] = useState<Answer | null>(null);
  // One date by default; "all dates" is a choice.
  const [all, setAll] = useState(false);
  // What the person already answered on other dates, and the answer waiting for a second press because it would replace one.
  const [earlier, setEarlier] = useState<{ slug: string; state: string }[]>([]), [confirming, setConfirming] = useState<Answer | null>(null);
  const address = `/@${encodeURIComponent(handle)}/events/${encodeURIComponent(slug)}/rsvp`;
  const told = useRef(onAnswer);
  useEffect(() => { told.current = onAnswer; });
  // Until the earlier answers are here, "all dates" could replace one unannounced, so it waits for them.
  const [known, setKnown] = useState<"loading" | "failed" | "ready">("loading");
  // A date already answered, on its own or through "all dates", shows that answer when it is opened.
  const read = useCallback(() => request<{ slug: string; state: string }[]>(address, { method: "GET" }).then((result) => {
    if (!result.ok) { setKnown("failed"); return; }
    setEarlier(result.data);
    const mine = result.data.find((answer) => answer.slug === slug)?.state;
    const now = mine === "going" || mine === "not_going" || mine === "waitlisted" ? mine : null;
    setAnswered(now);
    told.current?.(now);
    setKnown("ready");
  }), [address, slug]);
  useEffect(() => {
    if (signedIn) void read();
  }, [read, signedIn]);
  const docked = dock ? "max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-20 max-lg:mx-auto max-lg:max-w-[520px] max-lg:bg-background max-lg:px-4 max-lg:pt-3 max-lg:pb-[calc(12px+env(safe-area-inset-bottom))]" : "";
  if (!signedIn) return <div className={docked}><Button asChild variant="outline" className="min-h-11 w-full"><a href={signInHref}>{t("signInRsvp")}</a></Button></div>;
  async function answer(state: Answer) {
    const replaced = all && confirming !== state ? earlier.filter((answer) => answer.slug !== slug && answer.state !== state).length : 0;
    if (replaced) { setConfirming(state); setMessage(t("rsvpReplaces", { count: replaced })); return; }
    setBusy(true); setMessage(""); setConfirming(null); setShownByButton(false);
    const result = await request<{ outcome: "ok" | "full" | "open"; rsvp?: Answer; answered?: number; full?: number; here?: "ok" | "full" }>(address, { method: "POST", body: { state, ...(all ? { all: true } : {}) } });
    if (!result.ok) setMessage(result.status === 404 ? t("rsvpMembers") : t("rsvpFailed"));
    else if (result.data.answered !== undefined) {
      const here = result.data.here === "ok" ? state : null;
      setAnswered(here); onAnswer?.(here, true);
      setAll(false);
      const dates = result.data.answered ? t(state === "going" ? "rsvpGoingDates" : "rsvpNotGoingDates", { count: result.data.answered }) : "";
      setMessage([dates, result.data.full ? t("rsvpSomeFull", { count: result.data.full }) : ""].filter(Boolean).join(" "));
    } else if (result.data.outcome === "full") { setFull(true); setMessage(t("rsvpFull")); }
    // A seat is free after all: the answer to give is Going.
    else if (result.data.outcome === "open") { setFull(false); setMessage(t("waitOpen")); }
    // The blue button already says it: the sentence is for screen readers.
    else { setAnswered(state); onAnswer?.(state, true); setShownByButton(true); setMessage(state === "waitlisted" ? t("waiting") : t("rsvpSaved", { answer: t(state === "going" ? "rsvpGoing" : "rsvpNotGoing") })); }
    // What is stored now, for the next "all dates": full dates kept their old answer and unanswered ones have one.
    if (result.ok) await read();
    setBusy(false);
  }
  if (answered === "waitlisted" && !onAnswer) return <div className="grid gap-2" data-public-rsvp data-waiting="">
    <div className="flex items-center gap-3 rounded-[18px] border border-border bg-card px-3 py-2.5 shadow-soft"><AppTile app={{ icon: Clock, tone: "orange" }} className="size-9" />
      <span className="min-w-0"><span className="block text-sm font-medium">{t("waiting")}</span><span className="block text-xs text-muted-foreground">{t("waitingHint")}</span></span></div>
    <div className={cn("grid gap-2", docked)}>
      {!isFull && <Button type="button" data-round="" className="min-h-12 rounded-full font-semibold" disabled={busy} onClick={() => void answer("going")}>{t("takeSeat")}</Button>}
      <Button type="button" variant="outline" data-round="" className="min-h-12 rounded-full font-semibold" disabled={busy} onClick={() => void answer("not_going")}>{t("waitLeave")}</Button>
    </div>
    <p role="status" className="min-h-5 text-sm text-muted-foreground">{message === t("waiting") ? "" : message}</p>
  </div>;
  const white = "min-h-12 rounded-full border-transparent bg-card font-semibold shadow-soft";
  // Answered, on a page that shows the answer in its card: what goes with that answer, and no Going or Not going.
  if (onAnswer && answered && !changing) return <div className="grid gap-2" data-public-rsvp data-answered={answered} data-waiting={answered === "waitlisted" ? "" : undefined}>
    {answered === "going" && <>{online && <JoinOnline address={`/@${encodeURIComponent(handle)}/events/${encodeURIComponent(slug)}/link`} />}{calendar}</>}
    {answered === "waitlisted" && <>
      {!isFull && <Button type="button" data-round="" className="min-h-12 rounded-full font-semibold" disabled={busy} onClick={() => void answer("going")}>{t("takeSeat")}</Button>}
      <Button type="button" variant="outline" data-round="" className={white} disabled={busy} onClick={() => void answer("not_going")}>{t("waitLeave")}</Button>
    </>}
    <p role="status" className={shownByButton ? "sr-only" : "text-sm text-muted-foreground empty:hidden"}>{message === t("waiting") ? "" : message}</p>
  </div>;
  return <div className="grid gap-2" data-public-rsvp>
    {online && answered === "going" && <JoinOnline address={`/@${encodeURIComponent(handle)}/events/${encodeURIComponent(slug)}/link`} />}
    {waitlist && isFull && answered !== "going" && <Button type="button" data-round="" className="min-h-12 rounded-full font-semibold" disabled={busy} onClick={() => void answer("waitlisted")}>{t("waitJoin")}</Button>}
    {repeats && <Label className="flex min-h-14 items-center justify-between gap-3 rounded-[18px] border border-border bg-card px-4 shadow-soft">{t("allDates")}<Switch className={tapArea.switch} checked={all} disabled={busy} onCheckedChange={(value) => { setAll(value); setConfirming(null); setMessage(""); setShownByButton(false); }} /></Label>}
    <div className={cn("grid grid-cols-2 gap-2", docked)} data-rsvp-buttons="">
      {(["going", "not_going"] as const).map((state) => <Button key={state} type="button" variant={(suggested ?? answered) === state ? "default" : "outline"} data-round="" className="min-h-12 rounded-full font-semibold" disabled={busy || (all && known !== "ready")} aria-pressed={answered === state}
        onClick={() => void answer(state)}>{t(state === "going" ? "rsvpGoing" : "rsvpNotGoing")}</Button>)}
    </div>
    {all && known === "failed" && <div className="flex flex-wrap items-center justify-between gap-2">
      <p role="alert" className="text-sm text-muted-foreground">{t("answersFailed")}</p>
      <Button type="button" variant="outline" className="min-h-11" onClick={() => { setKnown("loading"); void read(); }}>{t("tryAgain")}</Button>
    </div>}
    <p role="status" className={shownByButton ? "sr-only" : "min-h-5 text-sm text-muted-foreground"}>{message || (suggested && answered !== suggested && known === "ready" ? t("rsvpConfirm", { answer: t(suggested === "going" ? "rsvpGoing" : "rsvpNotGoing") }) : "")}</p>
  </div>;
}
