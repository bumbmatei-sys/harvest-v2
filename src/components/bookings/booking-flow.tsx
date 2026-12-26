/**
 * Harvest-owned composition of the visitor's steps (docs/design/reference/booking: day, who, call, done, none, dbook): the stock Dialog (full screen on a
 * phone), the SlotPicker, the shared Field and Input, and the app's own code screen (SignInSteps) to confirm the address, without an account.
 */
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowLeft, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Illustration } from "@/components/illustration/illustration";
import { SignInSteps } from "@/components/sign-in/sign-in-steps";
import { SlotPicker } from "@/components/bookings/slot-picker";
import { BookingDone } from "@/components/bookings/booking-done";
import { dayPrint, monthStart, ownZone, zoneDay } from "@/lib/booking-ui";
import { validEmail } from "@/lib/first-run";
import type { ConfirmResult, HoldResult, PublicHost, PublicKind, PublicSlots, VisitorBooking } from "@/lib/booking";

type Step = "day" | "who" | "code" | "done" | "gone";
const json = async <T,>(url: string, init?: RequestInit): Promise<T | null> => {
  try { const response = await fetch(url, { cache: "no-store", ...init }); return response.ok ? await response.json() as T : null; } catch { return null; }
};
const post = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function BookingFlow({ handle, ministry, kindId, onClose }: { handle: string; ministry: string; kindId: string; onClose: () => void }) {
  const t = useTranslations("Booking.visitor"), format = useFormatter(), zone = ownZone();
  const base = `/@${handle}/booking`;
  const [offer, setOffer] = useState<{ hosts: PublicHost[]; proof: string } | null>(null), [failed, setFailed] = useState(false);
  const [thisMonth] = useState(() => monthStart(zoneDay(Date.now(), zone)));
  const [step, setStep] = useState<Step>("day"), [month, setMonth] = useState(thisMonth), [slots, setSlots] = useState<string[] | null>(null);
  const [day, setDay] = useState<string | null>(null), [start, setStart] = useState<string | null>(null), [round, setRound] = useState(0), [taken, setTaken] = useState(false);
  const [name, setName] = useState(""), [email, setEmail] = useState(""), [phone, setPhone] = useState(""), [note, setNote] = useState(""), [trap, setTrap] = useState("");
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [expired, setExpired] = useState(false), [booking, setBooking] = useState<VisitorBooking | null>(null);
  const [hold, setHold] = useState(""), [code, setCode] = useState(""), [invalid, setInvalid] = useState(false), [codeError, setCodeError] = useState(""), [resendAt, setResendAt] = useState(0);
  // One id for one attempt, so a second tap makes no second booking.
  const requestId = useRef("");
  const found = offer?.hosts.find((entry) => entry.kinds.some((kind) => kind.id === kindId));
  // A member who has not given a name is met as the ministry.
  const host = found && { ...found, name: found.name || ministry };
  const kind: PublicKind | undefined = host?.kinds.find((entry) => entry.id === kindId);
  useEffect(() => {
    let current = true;
    void json<{ hosts: PublicHost[]; proof: string }>(base).then((found) => { if (current) { setOffer(found); setFailed(!found || !found.hosts.some((entry) => entry.kinds.some((row) => row.id === kindId))); } });
    return () => { current = false; };
  }, [base, kindId]);
  useEffect(() => {
    let current = true;
    void json<PublicSlots>(`${base}/slots?${new URLSearchParams({ kind: kindId, from: month, days: "31", timeZone: zone })}`).then((found) => { if (current) setSlots(found?.slots ?? []); });
    return () => { current = false; };
  }, [base, kindId, month, zone, round]);

  const again = useCallback(() => { setTaken(true); setStart(null); setSlots(null); setRound((value) => value + 1); setStep("day"); }, []);
  /** Holds the time; holding it again with the same id sends a new code. */
  const holdTime = async () => {
    if (!start || !offer) return null;
    requestId.current ||= crypto.randomUUID();
    return json<HoldResult>(`${base}/hold`, post({ kind: kindId, startsAt: start, timeZone: zone, name: name.trim(), email: email.trim(),
      phone: kind?.place === "phone" ? phone.trim() : null, note: note.trim() || null, requestId: requestId.current, proof: offer.proof, website: trap as "" }));
  };
  const codeSent = (held: string) => { setHold(held); setCode(""); setInvalid(false); setCodeError(""); setResendAt(Date.now() + 30_000); };
  const book = async () => {
    if (busy) return;
    setBusy(true); setProblem(""); 
    const result = await holdTime();
    setBusy(false);
    if (!result) { setProblem(t("problem")); return; }
    if (result.outcome === "taken") { requestId.current = ""; again(); return; }
    if (result.outcome === "limit") { setProblem(t("limit", { ministry: result.ministry })); return; }
    if (result.outcome === "booked") { setBooking(result.booking); setStep("done"); return; }
    codeSent(result.hold); setStep("code");
  };
  const resend = async () => {
    const result = await holdTime();
    if (result?.outcome === "held") codeSent(result.hold);
    else if (result?.outcome === "taken") { requestId.current = ""; again(); }
    else setCodeError(t("problem"));
  };
  const confirm = async (digits: string) => {
    if (busy) return;
    setBusy(true); setCodeError("");
    const result = await json<ConfirmResult>(`${base}/confirm`, post({ hold, code: digits }));
    setBusy(false);
    if (!result) { setCodeError(t("problem")); return; }
    if (result.outcome === "wrong_code") { setInvalid(true); return; }
    // The held time is let go: the person chooses again.
    if (result.outcome === "expired") { requestId.current = ""; setExpired(true); again(); return; }
    if (result.outcome === "limit") { requestId.current = ""; setProblem(t("limit", { ministry: result.ministry })); setStep("who"); return; }
    setBooking(result.booking); setStep("done");
  };

  const clock = (iso: string) => format.dateTime(new Date(iso), { hour: "numeric", minute: "2-digit", timeZone: zone });
  const length = kind ? t("minutes", { minutes: kind.minutes }) : "";
  const none = slots !== null && slots.length === 0 && !taken && month === thisMonth && host?.nextFree === null;
  const ready = name.trim() && validEmail(email) && (kind?.place !== "phone" || phone.trim().length > 0);
  const title = step === "who" ? t("details") : kind?.name ?? t("book");
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent showCloseButton={false} aria-describedby={undefined} data-booking-flow={step}
      className="flex max-h-dvh flex-col gap-4 overflow-y-auto p-4 max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none sm:max-h-[92dvh] sm:max-w-lg">
      {step === "code" ? <DialogTitle className="sr-only">{t("book")}</DialogTitle> : <div className="flex items-center gap-2">
        {step === "who" ? <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={t("back")} onClick={() => setStep("day")}><ArrowLeft aria-hidden="true" /></Button> : <span className="size-11" />}
        <DialogTitle className="min-w-0 flex-1 truncate text-center">{title}</DialogTitle>
        <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={t("close")} onClick={onClose}><X aria-hidden="true" /></Button>
      </div>}
      {failed ? <p role="alert" className="py-10 text-center text-muted-foreground">{t("notAvailable")}</p>
        : !offer || !host || !kind ? <div className="space-y-3" aria-busy="true"><Skeleton className="h-72" /><Skeleton className="h-24" /></div>
          : step === "day" ? (none ? <div className="flex flex-col items-center gap-3 py-8 text-center" data-booking-none="">
            <Illustration name="emptyEvents" size="md" /><h2 className="text-xl font-semibold">{t("noneTitle")}</h2><p className="text-muted-foreground">{t("noneLine")}</p>
            <Button type="button" variant="secondary" className="h-12 w-full rounded-full" onClick={onClose}>{t("backTo", { ministry })}</Button></div>
            : <>
              <p className="text-center text-sm text-muted-foreground">{t("with", { name: host.name })}{" "}{length}</p>
              {taken && <p role="alert" className="rounded-2xl bg-muted p-3 text-sm">{t(expired ? "expired" : "taken")}</p>}
              <SlotPicker slots={slots ?? []} loading={slots === null} zone={zone} month={month} onMonth={(next) => { setSlots(null); setMonth(next); setDay(null); setStart(null); }}
                day={day} onDay={(next) => { setDay(next); setStart(null); }} value={start} onPick={(value) => { setStart(value); setTaken(false); setExpired(false); }} />
              <div className="sticky -bottom-4 -mx-4 -mb-4 shrink-0 bg-background p-4"><Button type="button" className="h-12 w-full rounded-full" disabled={!start} onClick={() => setStep("who")} data-booking-next="">{t("next")}</Button></div>
            </>)
            : step === "who" && start ? <form className="flex flex-col gap-4" noValidate onSubmit={(event) => { event.preventDefault(); if (ready) void book(); }}>
              <div className="rounded-2xl border bg-card p-3.5 shadow-soft"><p className="font-semibold">{t("when", { day: format.dateTime(dayPrint(zoneDay(start, zone)), { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }), time: clock(start) })}</p>
                <p className="text-sm text-muted-foreground">{t("kindWith", { kind: kind.name, name: host.name })}</p></div>
              <Field><FieldLabel htmlFor="booking-name">{t("name")}</FieldLabel><Input id="booking-name" autoComplete="name" className="min-h-12" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} /></Field>
              <Field><FieldLabel htmlFor="booking-email">{t("email")}</FieldLabel><Input id="booking-email" type="email" autoComplete="email" className="min-h-12" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
              {kind.place === "phone" && <Field><FieldLabel htmlFor="booking-phone">{t("phone")}</FieldLabel><Input id="booking-phone" type="tel" autoComplete="tel" className="min-h-12" maxLength={40} value={phone} onChange={(event) => setPhone(event.target.value)} /></Field>}
              <Field><FieldLabel htmlFor="booking-note">{t("note")}</FieldLabel><Textarea id="booking-note" rows={3} maxLength={1000} placeholder={t("noteHint")} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
              <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="sr-only" value={trap} onChange={(event) => setTrap(event.target.value)} />
              {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
              <Button type="submit" className="h-12 w-full rounded-full" disabled={!ready || busy} data-booking-submit="">{t("bookTime")}</Button>
              <p className="text-center text-sm text-muted-foreground">{t("use", { ministry })}</p>
            </form>
              : step === "code" ? <SignInSteps step="code" email={email.trim()} onEmail={setEmail} onSend={() => undefined} code={code} onCode={(value) => { setCode(value); setInvalid(false); }}
                onComplete={(value) => void confirm(value)} onResend={() => void resend()} onChangeEmail={() => setStep("who")} resendAt={resendAt} busy={busy} invalid={invalid} error={codeError} />
                : booking && <BookingDone booking={booking} zone={zone} />}
    </DialogContent>
  </Dialog>;
}
