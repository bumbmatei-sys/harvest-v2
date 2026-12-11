"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { HeartHandshake } from "lucide-react";
import { CheckboxCards } from "@/components/forms/kit-checkbox-cards";
import { RadioCards } from "@/components/forms/kit-radio-cards";
import { useCrmRequest } from "@/components/crm/request";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";

/**
 * Send a prayer request during a live stream (L4): the request, an explicit named or anonymous choice (nothing pre-selected), the private review consent
 * and a separate, unchecked prayer wall opt-in. The notice says who can see the author, as the G7 policy requires. Only mounted where the server allows
 * collection; the server refuses it everywhere else. The text is never kept in the page after sending.
 */
export function LivePrayerSheet({ slug, eventId }: { slug: string; eventId: string }) {
  const t = useTranslations("CommunityLive.prayer"), request = useCrmRequest(), id = useId();
  const [open, setOpen] = useState(false), [body, setBody] = useState(""), [identity, setIdentity] = useState("");
  const [checks, setChecks] = useState<string[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(""), [sent, setSent] = useState(false);
  const named = t("named"), anonymous = t("anonymous"), consent = t("consent"), wall = t("wall");
  const length = [...body.trim()].length;
  const ready = length >= 1 && length <= 1000 && (identity === named || identity === anonymous) && checks.includes(consent);
  function reset() { setBody(""); setIdentity(""); setChecks([]); setError(""); setSent(false); }
  async function submit() {
    setBusy(true); setError("");
    const result = await request(`/api/communities/${slug}/live/${eventId}/prayer`, { method: "POST",
      body: { body: body.trim(), identity: identity === named ? "named" : "anonymous", privateReviewConsent: true, wallOptIn: checks.includes(wall) } });
    setBusy(false);
    if (!result.ok) { setError(result.status === 429 ? t("slowDown") : result.error); return; }
    setBody(""); setSent(true);
  }
  return <Sheet open={open} onOpenChange={(next) => { setOpen(next); if (next) reset(); }}>
    <SheetTrigger asChild><Button variant="outline" className="min-h-11"><HeartHandshake aria-hidden="true" />{t("open")}</Button></SheetTrigger>
    <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md" data-live-prayer-sheet="">
      <SheetHeader><SheetTitle>{t("title")}</SheetTitle></SheetHeader>
      {sent ? <p role="status" className="px-4 text-sm">{t("sent")}</p> : <form id={`${id}-form`} className="grid gap-6 px-4" onSubmit={(event) => { event.preventDefault(); if (ready && !busy) void submit(); }}>
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        <Field>
          <FieldLabel htmlFor={`${id}-body`}>{t("request")}</FieldLabel>
          <Textarea id={`${id}-body`} rows={5} value={body} maxLength={1000} required onChange={(event) => setBody(event.target.value)} />
          <FieldDescription className="text-end tabular-nums">{t("count", { count: length })}</FieldDescription>
        </Field>
        <div className="grid gap-3">
          <p id={`${id}-identity`} className="text-sm font-medium">{t("identity")}</p>
          <p id={`${id}-notice`} className="text-sm text-muted-foreground" data-live-prayer-notice="">{t("notice")}</p>
          <RadioCards name="identity" options={[named, anonymous]} value={identity} onChange={setIdentity} labelledBy={`${id}-identity ${id}-notice`} />
        </div>
        <div className="grid gap-3">
          <p id={`${id}-sharing`} className="text-sm font-medium">{t("sharing")}</p>
          <CheckboxCards options={[consent, wall]} value={checks} onChange={setChecks} labelledBy={`${id}-sharing`} />
        </div>
      </form>}
      <SheetFooter>
        {sent ? <Button className="min-h-11" onClick={() => setOpen(false)}>{t("close")}</Button>
          : <Button type="submit" form={`${id}-form`} className="min-h-11" disabled={!ready || busy}>{t(busy ? "sending" : "send")}</Button>}
      </SheetFooter>
    </SheetContent>
  </Sheet>;
}
