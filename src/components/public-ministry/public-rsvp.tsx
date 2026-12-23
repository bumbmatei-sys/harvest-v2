"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { tapArea } from "@/lib/tap-area";
import { request } from "@/hooks/use-request";

type Answer = "going" | "not_going";
/**
 * RSVP on a public event. A signed-out visitor is sent to sign in and back to the event; a signed-in one answers through the ministry's existing RSVP rules
 * (members only). Nothing is sent to anyone.
 */
export function PublicRsvp({ handle, slug, signedIn, signInHref, repeats = false }: { handle: string; slug: string; signedIn: boolean; signInHref: string; /** More dates can be answered at once. */ repeats?: boolean }) {
  const t = useTranslations("PublicMinistry");
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(""), [answered, setAnswered] = useState<Answer | null>(null);
  // One date by default; "all dates" is a choice.
  const [all, setAll] = useState(false);
  // What the person already answered on other dates, and the answer waiting for a second press because it would replace one.
  const [earlier, setEarlier] = useState<{ slug: string; state: string }[]>([]), [confirming, setConfirming] = useState<Answer | null>(null);
  const address = `/@${encodeURIComponent(handle)}/events/${encodeURIComponent(slug)}/rsvp`;
  // Until the earlier answers are here, "all dates" could replace one unannounced, so it waits for them.
  const [known, setKnown] = useState<"loading" | "failed" | "ready">("loading");
  // A date already answered, on its own or through "all dates", shows that answer when it is opened.
  const read = useCallback(() => request<{ slug: string; state: string }[]>(address, { method: "GET" }).then((result) => {
    if (!result.ok) { setKnown("failed"); return; }
    setEarlier(result.data);
    const mine = result.data.find((answer) => answer.slug === slug)?.state;
    setAnswered(mine === "going" || mine === "not_going" ? mine : null);
    setKnown("ready");
  }), [address, slug]);
  useEffect(() => {
    if (signedIn && repeats) void read();
  }, [read, signedIn, repeats]);
  if (!signedIn) return <Button asChild variant="outline" className="min-h-11 w-full"><a href={signInHref}>{t("signInRsvp")}</a></Button>;
  async function answer(state: Answer) {
    const replaced = all && confirming !== state ? earlier.filter((answer) => answer.slug !== slug && answer.state !== state).length : 0;
    if (replaced) { setConfirming(state); setMessage(t("rsvpReplaces", { count: replaced })); return; }
    setBusy(true); setMessage(""); setConfirming(null);
    const result = await request<{ outcome: "ok" | "full"; rsvp?: Answer; answered?: number; full?: number; here?: "ok" | "full" }>(address, { method: "POST", body: { state, ...(all ? { all: true } : {}) } });
    if (!result.ok) setMessage(result.status === 404 ? t("rsvpMembers") : t("rsvpFailed"));
    else if (result.data.answered !== undefined) {
      if (result.data.here === "ok") setAnswered(state); else setAnswered(null);
      setAll(false);
      const dates = result.data.answered ? t(state === "going" ? "rsvpGoingDates" : "rsvpNotGoingDates", { count: result.data.answered }) : "";
      setMessage([dates, result.data.full ? t("rsvpSomeFull", { count: result.data.full }) : ""].filter(Boolean).join(" "));
    } else if (result.data.outcome === "full") setMessage(t("rsvpFull"));
    else { setAnswered(state); setMessage(t("rsvpSaved", { answer: t(state === "going" ? "rsvpGoing" : "rsvpNotGoing") })); }
    // What is stored now, for the next "all dates": full dates kept their old answer and unanswered ones have one.
    if (repeats && result.ok) await read();
    setBusy(false);
  }
  return <div className="grid gap-2" data-public-rsvp>
    {repeats && <Label className="flex min-h-11 items-center gap-3"><Checkbox className={tapArea.box} checked={all} disabled={busy} onCheckedChange={(value) => { setAll(value === true); setConfirming(null); setMessage(""); }} />{t("allDates")}</Label>}
    <div className="grid grid-cols-2 gap-2">
      {(["going", "not_going"] as const).map((state) => <Button key={state} type="button" variant={answered === state ? "default" : "outline"} data-round="" className="min-h-12 rounded-full font-semibold" disabled={busy || (all && known !== "ready")} aria-pressed={answered === state}
        onClick={() => void answer(state)}>{t(state === "going" ? "rsvpGoing" : "rsvpNotGoing")}</Button>)}
    </div>
    {all && known === "failed" && <div className="flex flex-wrap items-center justify-between gap-2">
      <p role="alert" className="text-sm text-muted-foreground">{t("answersFailed")}</p>
      <Button type="button" variant="outline" className="min-h-11" onClick={() => { setKnown("loading"); void read(); }}>{t("tryAgain")}</Button>
    </div>}
    <p role="status" className="min-h-5 text-sm text-muted-foreground">{message}</p>
  </div>;
}
