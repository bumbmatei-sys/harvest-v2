"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { request } from "@/hooks/use-request";

type Answer = "going" | "not_going";
/**
 * RSVP on a public event. A signed-out visitor is sent to sign in and back to the event; a signed-in one answers through the ministry's existing RSVP rules
 * (members only). Nothing is sent to anyone.
 */
export function PublicRsvp({ handle, slug, signedIn, signInHref }: { handle: string; slug: string; signedIn: boolean; signInHref: string }) {
  const t = useTranslations("PublicMinistry");
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(""), [answered, setAnswered] = useState<Answer | null>(null);
  if (!signedIn) return <Button asChild variant="outline" className="min-h-11 w-full"><a href={signInHref}>{t("signInRsvp")}</a></Button>;
  async function answer(state: Answer) {
    setBusy(true); setMessage("");
    const result = await request<{ outcome: "ok" | "full"; rsvp?: Answer }>(`/l/${encodeURIComponent(handle)}/events/${encodeURIComponent(slug)}/rsvp`, { method: "PUT", body: { state } });
    if (!result.ok) setMessage(result.status === 404 ? t("rsvpMembers") : t("rsvpFailed"));
    else if (result.data.outcome === "full") setMessage(t("rsvpFull"));
    else { setAnswered(state); setMessage(t("rsvpSaved", { answer: t(state === "going" ? "rsvpGoing" : "rsvpNotGoing") })); }
    setBusy(false);
  }
  return <div className="grid gap-2" data-public-rsvp>
    <div className="grid grid-cols-2 gap-2">
      {(["going", "not_going"] as const).map((state) => <Button key={state} type="button" variant={answered === state ? "default" : "outline"} className="min-h-11" disabled={busy} aria-pressed={answered === state}
        onClick={() => void answer(state)}>{t(state === "going" ? "rsvpGoing" : "rsvpNotGoing")}</Button>)}
    </div>
    <p role="status" className="min-h-5 text-sm text-muted-foreground">{message}</p>
  </div>;
}
