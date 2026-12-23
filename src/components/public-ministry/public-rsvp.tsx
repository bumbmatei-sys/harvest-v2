"use client";
import { useState } from "react";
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
  if (!signedIn) return <Button asChild variant="outline" className="min-h-11 w-full"><a href={signInHref}>{t("signInRsvp")}</a></Button>;
  async function answer(state: Answer) {
    setBusy(true); setMessage("");
    const result = await request<{ outcome: "ok" | "full"; rsvp?: Answer; full?: number }>(`/@${encodeURIComponent(handle)}/events/${encodeURIComponent(slug)}/rsvp`, { method: "POST", body: { state, ...(all ? { all: true } : {}) } });
    if (!result.ok) setMessage(result.status === 404 ? t("rsvpMembers") : t("rsvpFailed"));
    else if (result.data.outcome === "full") setMessage(t("rsvpFull"));
    else {
      setAnswered(state);
      const saved = t("rsvpSaved", { answer: t(state === "going" ? "rsvpGoing" : "rsvpNotGoing") });
      setMessage(result.data.full ? `${saved} ${t("rsvpSomeFull", { count: result.data.full })}` : saved);
    }
    setBusy(false);
  }
  return <div className="grid gap-2" data-public-rsvp>
    {repeats && <Label className="flex min-h-11 items-center gap-3"><Checkbox className={tapArea.box} checked={all} disabled={busy} onCheckedChange={(value) => setAll(value === true)} />{t("allDates")}</Label>}
    <div className="grid grid-cols-2 gap-2">
      {(["going", "not_going"] as const).map((state) => <Button key={state} type="button" variant={answered === state ? "default" : "outline"} className="min-h-11" disabled={busy} aria-pressed={answered === state}
        onClick={() => void answer(state)}>{t(state === "going" ? "rsvpGoing" : "rsvpNotGoing")}</Button>)}
    </div>
    <p role="status" className="min-h-5 text-sm text-muted-foreground">{message}</p>
  </div>;
}
