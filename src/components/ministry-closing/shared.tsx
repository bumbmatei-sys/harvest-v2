/** Reuse only: the shared PhoneSheet, Button, Field, Input and Illustration. Founder-approved drawings, docs/design/reference/close-ministry (25 Dec 2026). Notes: docs/ui-sources/close-ministry.md. */
"use client";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Illustration } from "@/components/illustration/illustration";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { signOut as signOutDevice } from "@/lib/sign-out";
import { zonedDate } from "@/lib/time-zone";

export const CLOSING_DAYS = 30;
/** The full-width round buttons of the approved drawings. */
export const bigButton = "min-h-[52px] w-full rounded-full text-[15px] font-semibold";

/** "December 25", in the ministry's time zone. */
export function useDay(timeZone: string) {
  const locale = useLocale();
  const format = new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", timeZone });
  return (value: string | number | Date) => format.format(new Date(value));
}
/** Whole calendar days from now to the erase day in the ministry's time zone, never below zero. */
export function daysLeft(erasedAfter: string, timeZone: string, now = new Date()) {
  const day = (date: Date) => { const { year, month, day } = zonedDate(date, timeZone); return Date.UTC(year, month - 1, day); };
  return Math.min(CLOSING_DAYS, Math.max(0, Math.round((day(new Date(erasedAfter)) - day(now)) / 86_400_000)));
}

/** A fresh sign-in starts by ending this one; the sign-in page then comes back to `next`. */
export async function signInAgain(next: string) {
  if (await signOutDevice(undefined, { force: true }).catch(() => undefined) === null) return;
  window.location.replace(`/sign-in?personal=1&next=${encodeURIComponent(next)}`);
}

/**
 * The drawer of closing and of keeping: sign in again when the sign-in is old, then (closing only) the ministry's name and one red button.
 * A refusal for an old sign-in turns it back into the sign-in step.
 */
export function ClosingSheet({ mode, open, onOpenChange, fresh, tenantId, name, erasedOn, returnTo, onDone }: {
  mode: "close" | "keep"; open: boolean; onOpenChange: (open: boolean) => void; fresh: boolean; tenantId: string; name: string; erasedOn: string; returnTo: string; onDone: () => void;
}) {
  const t = useTranslations("MinistryClosing");
  const [typed, setTyped] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(""), [stale, setStale] = useState(false);
  const signIn = !fresh || stale, title = t(mode === "close" ? "title" : "keep");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || (mode === "close" && typed.trim() !== name.trim())) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/workspaces/${tenantId}/closing`, mode === "close"
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: typed }) }
        : { method: "DELETE" });
      if (response.ok) { onDone(); return; }
      const body = await response.json().catch(() => ({})) as { details?: { code?: string } };
      if (response.status === 401) { setStale(true); setBusy(false); return; }
      setError(t(body.details?.code === "NAME_MISMATCH" ? "wrongName" : "failed"));
    } catch { setError(t("failed")); }
    setBusy(false);
  }
  const cancel = <Button type="button" variant="secondary" className={bigButton} onClick={() => onOpenChange(false)}>{t("cancel")}</Button>;
  return <PhoneSheet open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
    <PhoneSheetContent fit title={title} closeLabel={t("close")} className="overflow-y-auto" data-closing-sheet={mode}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="flex justify-center py-2"><Illustration name={signIn ? (mode === "close" ? "ministryLock" : "ministryOpen") : mode === "close" ? "ministryClosing" : "ministryOpen"} size="md" /></div>
        <p className="px-3 text-center text-sm text-muted-foreground">{mode === "keep" ? t(signIn ? "keepText" : "keepTextFresh") : signIn ? t("againText") : t("confirmText", { date: erasedOn })}</p>
        {signIn ? <Button type="button" data-accent-action={mode === "keep" ? "" : undefined} className={bigButton} onClick={() => void signInAgain(returnTo)}>{t(mode === "keep" ? "signInAndKeep" : "signInAgain")}</Button>
          : <>
            {mode === "close" && <Field><FieldLabel htmlFor="closing-name" className="block">{t.rich("typeName", { name, b: (chunks) => <b className="font-semibold">{chunks}</b> })}</FieldLabel>
              <Input id="closing-name" className="min-h-[52px] rounded-2xl px-4 text-base" value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" spellCheck={false} disabled={busy} /></Field>}
            {error && <p role="alert" className="text-center text-sm text-destructive">{error}</p>}
            {mode === "close" ? <Button type="submit" variant="destructive" className={bigButton} disabled={busy || typed.trim() !== name.trim()}>{busy ? t("closing") : t("confirm")}</Button>
              : <Button type="submit" data-accent-action="" className={bigButton} disabled={busy}>{busy ? t("keeping") : t("keep")}</Button>}
          </>}
        {cancel}
      </form>
    </PhoneSheetContent>
  </PhoneSheet>;
}

/** Whether the sign-in is recent enough; an unreadable answer is treated as old, so the person is asked to sign in again. */
export async function fetchFresh(tenantId: string) {
  const response = await fetch(`/api/workspaces/${tenantId}/closing`, { cache: "no-store" }).catch(() => null);
  const body = response?.ok ? await response.json().catch(() => null) as { fresh?: boolean } | null : null;
  return body?.fresh === true;
}
