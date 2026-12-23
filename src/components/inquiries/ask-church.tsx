"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";

import { requestDay } from "@/components/inquiries/request-card";
import { ResponsivePanel } from "@/components/responsive-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { SendOutcome } from "@/lib/inquiries";
import { notify } from "@/lib/toast";

export type AskPurpose = "visit" | "contact";

/** Asking a church to visit or to get in touch: filled in, checked, then sent. Nothing is emailed: the church reads it in Harvest. */
export function AskChurch({ churchId, churchName, purpose, onClose, onSent }: { churchId: string; churchName: string; /** null: closed. */ purpose: AskPurpose | null; onClose: () => void; onSent: () => void }) {
  const t = useTranslations("Requests"), shared = useTranslations("Inquiries"), locale = useLocale();
  const [text, setText] = useState(""), [day, setDay] = useState(""), [share, setShare] = useState(false);
  const [review, setReview] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [signedOut, setSignedOut] = useState(false);
  const close = () => { setReview(false); setProblem(""); onClose(); };
  async function send() {
    setBusy(true); setProblem(""); setSignedOut(false);
    const response = await fetch(`/api/account/churches/${churchId}/inquiry`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ purpose, message: text.trim(), shareEmail: share, visitOn: purpose === "visit" && day ? day : null }) }).catch(() => null);
    setBusy(false);
    // Signed out meanwhile: sign in in another tab; what was typed stays here.
    if (response?.status === 401) { setSignedOut(true); return; }
    if (!response?.ok) { setProblem(response?.status === 429 ? shared("limited") : response?.status === 404 ? t("cannotReceive") : shared("failed")); return; }
    const { outcome } = await response.json() as { outcome: SendOutcome };
    if (outcome !== "sent") { setProblem(t("alreadySent")); onSent(); return; }
    setText(""); setDay(""); setShare(false); close(); notify.success(t("sent")); onSent();
  }
  const title = review ? shared("check") : t(purpose === "visit" ? "askVisit" : "contact");
  return <ResponsivePanel open={purpose !== null} onOpenChange={(open) => { if (!open && !busy) close(); }} title={title} name="data-ask-church">
    {signedOut && <Alert className="mb-4" role="alert"><AlertDescription className="flex flex-wrap items-center justify-between gap-3">{t("signedOut")}<Button asChild variant="outline" className="min-h-11"><a href="/sign-in?personal=1" target="_blank" rel="noopener">{t("signIn")}</a></Button></AlertDescription></Alert>}
    {problem && <Alert variant="destructive" role="alert" className="mb-4"><AlertDescription>{problem}</AlertDescription></Alert>}
    {review ? <div className="space-y-4">
      <p className="text-sm font-medium">{churchName}</p>
      <div className="space-y-2 text-sm">
        {purpose === "visit" && day && <p className="text-muted-foreground">{requestDay(day, locale)}</p>}
        <p className="whitespace-pre-line break-words">{text.trim()}</p>
        <p className="text-muted-foreground">{t(share ? "emailShared" : "nameOnly")}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Button type="button" variant="outline" className="min-h-11" onClick={() => setReview(false)}>{shared("edit")}</Button>
        <Button type="button" className="min-h-11" disabled={busy} onClick={() => void send()}>{shared("send")}</Button>
      </div>
    </div> : <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); setProblem(""); setReview(true); }}>
      {purpose === "visit" && <Field><FieldLabel htmlFor="ask-day">{t("visitDate")}</FieldLabel><Input id="ask-day" type="date" className="min-h-11" value={day} onChange={(event) => setDay(event.target.value)} /></Field>}
      <Field><FieldLabel htmlFor="ask-message">{shared("message")}</FieldLabel><Textarea id="ask-message" rows={4} required maxLength={1000} value={text} onChange={(event) => setText(event.target.value)} /></Field>
      <label htmlFor="ask-share" className="flex min-h-11 items-center gap-3 text-sm"><Checkbox id="ask-share" checked={share} onCheckedChange={(on) => setShare(on === true)} />{t("shareEmail")}</label>
      <Button type="submit" className="min-h-11" disabled={!text.trim()}>{shared("check")}</Button>
    </form>}
  </ResponsivePanel>;
}
