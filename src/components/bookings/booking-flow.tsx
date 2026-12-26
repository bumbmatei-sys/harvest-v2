/**
 * Harvest-owned composition of the visitor's steps (docs/design/reference/booking: day, who, call, done, none, dbook): the stock Dialog (full screen on a
 * phone), the SlotPicker, the shared Field and Input, and the app's own code screen (SignInSteps) to confirm the address, without an account.
 */
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowLeft, Clock, Globe, MapPin, Phone, Video, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Illustration } from "@/components/illustration/illustration";
import { SignInSteps } from "@/components/sign-in/sign-in-steps";
import { SlotPicker } from "@/components/bookings/slot-picker";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { Initials, bookingCard } from "@/components/bookings/row";
import { useMediaQuery } from "@/hooks/use-media-query";
import { BookingDone } from "@/components/bookings/booking-done";
import { dayPrint, hourSpan, monthStart, ownZone, zoneCity, zoneDay } from "@/lib/booking-ui";
import { validEmail } from "@/lib/first-run";
import { cn } from "@/lib/utils";
import type { ConfirmResult, HoldResult, PublicHost, PublicKind, PublicSlots, VisitorBooking } from "@/lib/booking";

type Step = "day" | "who" | "code" | "done" | "gone";
const json = async <T,>(url: string, init?: RequestInit): Promise<T | null> => {
  try { const response = await fetch(url, { cache: "no-store", ...init }); return response.ok ? await response.json() as T : null; } catch { return null; }
};
const post = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function BookingFlow({ handle, ministry, kindId, onClose }: { handle: string; ministry: string; kindId: string; onClose: () => void }) {
  const t = useTranslations("Booking.visitor"), v = useTranslations("Booking.picker"), u = useTranslations("ComponentsUiSheet"), format = useFormatter(), zone = ownZone();
  const base = `/@${handle}/booking`, wide = useMediaQuery("(min-width: 1024px)");
  const [offer, setOffer] = useState<{ hosts: PublicHost[]; proof: string } | null>(null), [failed, setFailed] = useState(false);
  // No answer is not the same as no times or no meeting: it is said, with a way to try again.
  const [lost, setLost] = useState(false), [slotsLost, setSlotsLost] = useState(false), [asked, setAsked] = useState(0);
  const [thisMonth] = useState(() => monthStart(zoneDay(Date.now(), zone)));
  const [step, setStep] = useState<Step>("day"), [turned, setMonth] = useState<string | null>(null), [slots, setSlots] = useState<string[] | null>(null);
  const [day, setDay] = useState<string | null>(null), [start, setStart] = useState<string | null>(null), [round, setRound] = useState(0), [taken, setTaken] = useState(false);
  const [name, setName] = useState(""), [email, setEmail] = useState(""), [phone, setPhone] = useState(""), [note, setNote] = useState(""), [trap, setTrap] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [expired, setExpired] = useState(false), [booking, setBooking] = useState<VisitorBooking | null>(null);
  const [hold, setHold] = useState(""), [code, setCode] = useState(""), [invalid, setInvalid] = useState(false), [codeError, setCodeError] = useState(""), [resendAt, setResendAt] = useState(0);
  // One id for one attempt, so a second tap makes no second booking; anything changed makes a new one.
  const requestId = useRef(""), attempt = useRef("");
  const found = offer?.hosts.find((entry) => entry.kinds.some((kind) => kind.id === kindId));
  // A member who has not given a name is met as the ministry.
  const host = found && { ...found, name: found.name || ministry };
  const kind: PublicKind | undefined = host?.kinds.find((entry) => entry.id === kindId);
  useEffect(() => {
    let current = true;
    void fetch(base, { cache: "no-store" }).then(async (response) => response.ok ? await response.json() as { hosts: PublicHost[]; proof: string } : response.status < 500 && response.status !== 429 ? "gone" as const : null).catch(() => null)
      .then((found) => {
        if (!current) return;
        if (found === null) { setLost(true); return; }
        setOffer(found === "gone" ? null : found); setFailed(found === "gone" || !found.hosts.some((entry) => entry.kinds.some((row) => row.id === kindId)));
      });
    return () => { current = false; };
  }, [base, kindId, asked]);
  // It opens on the month of the first free time.
  const month = turned ?? (found?.nextFree ? monthStart(zoneDay(found.nextFree, zone)) : thisMonth), offered = !!offer;
  useEffect(() => {
    if (!offered) return;
    let current = true;
    void json<PublicSlots>(`${base}/slots?${new URLSearchParams({ kind: kindId, from: month, days: "31", timeZone: zone })}`).then((found) => { if (current) { setSlots(found?.slots ?? null); setSlotsLost(!found); } });
    return () => { current = false; };
  }, [base, kindId, month, zone, round, offered]);

  const again = useCallback(() => { setTaken(true); setStart(null); setSlots(null); setRound((value) => value + 1); setStep("day"); }, []);
  /** Holds the time; holding it again with the same id sends a new code. */
  const holdTime = async () => {
    if (!start || !offer) return null;
    const chosen = JSON.stringify([start, name.trim(), email.trim(), phone.trim(), note.trim()]);
    if (chosen !== attempt.current) { attempt.current = chosen; requestId.current = ""; }
    requestId.current ||= crypto.randomUUID();
    // Every attempt names the hold this page already has, a retry too, so nobody is told their own time is taken.
    // One code a minute for one address: a second try inside that minute is told to wait, not that something broke.
    try {
      const response = await fetch(`${base}/hold`, { cache: "no-store", ...post({ kind: kindId, startsAt: start, timeZone: zone, name: name.trim(), email: email.trim(),
      phone: kind?.place === "phone" ? phone.trim() : null, note: note.trim() || null, requestId: requestId.current, previous: hold || undefined, proof: offer.proof, website: trap as "" }) });
      return response.ok ? await response.json() as HoldResult : response.status === 429 ? "wait" as const : null;
    } catch { return null; }
  };
  const codeSent = (held: string) => { setHold(held); setCode(""); setInvalid(false); setCodeError(""); setResendAt(Date.now() + 60_000); };
  const book = async () => {
    if (busy) return;
    setBusy(true); setProblem(""); 
    const result = await holdTime();
    setBusy(false);
    if (result === "wait" || !result) { setProblem(t(result ? "wait" : "problem")); return; }
    if (result.outcome === "taken") { requestId.current = ""; again(); return; }
    if (result.outcome === "limit") { setProblem(t("limit", { ministry: result.ministry })); return; }
    if (result.outcome === "booked") { setBooking(result.booking); setStep("done"); return; }
    codeSent(result.hold); setStep("code");
  };
  const resend = async () => {
    const result = await holdTime();
    if (result === "wait") setCodeError(t("wait"));
    else if (result?.outcome === "held") codeSent(result.hold);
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
  const span = (from: string, minutes: number) => hourSpan(clock(from), clock(new Date(Date.parse(from) + minutes * 60_000).toISOString()));
  const none = slots !== null && slots.length === 0 && !taken && month === thisMonth && host?.nextFree === null;
  const ready = name.trim() && validEmail(email) && (kind?.place !== "phone" || phone.replace(/\D/g, "").length >= 6);
  const title = step === "who" ? t("details") : kind?.name ?? t("book");
  // A click beside the window, Escape, Close or Back never throws typed details away without asking.
  const typed = step !== "done" && [name, email, phone, note].some((value) => value.trim() !== "");
  const close = () => { if (typed) setLeaving(true); else onClose(); };
  const field = "h-[52px] rounded-2xl border-0 bg-card! px-4 text-base shadow-soft! md:text-base";
  const main = "h-[52px] w-full rounded-full text-base font-semibold";
  const back = () => (step === "who" ? setStep("day") : close());
  const columns = wide && step === "day" && !none && !!kind && !!host;
  const bare = step === "code" || step === "done";
  const Where = kind?.place === "phone" ? Phone : kind?.place === "video" ? Video : MapPin;
  const picker = <SlotPicker slots={slots ?? []} loading={slots === null && !slotsLost} failed={slotsLost} onRetry={() => { setSlotsLost(false); setSlots(null); setRound((value) => value + 1); }} zone={zone} month={month} onMonth={(next) => { setSlots(null); setSlotsLost(false); setMonth(next); setDay(null); setStart(null); }}
    day={day} onDay={(next) => { setDay(next); setStart(null); }} value={start} onPick={(value) => { setStart(value); setTaken(false); setExpired(false); }}
    columns={columns ? { info: <div className="space-y-3">
      <Initials name={host!.name} className="size-[60px] text-xl" />
      <h2 className="text-[23px] leading-tight font-semibold tracking-tight">{t("kindWith", { kind: kind!.name, name: host!.name })}</h2>
      <ul className="space-y-2 text-[15px] text-muted-foreground">
        <li className="flex items-center gap-2.5"><Clock aria-hidden="true" className="size-[18px] shrink-0" />{t("minutes", { minutes: kind!.minutes })}</li>
        <li className="flex items-center gap-2.5"><Where aria-hidden="true" className="size-[18px] shrink-0" />{kind!.place === "in_person" ? kind!.address : t(kind!.place === "phone" ? "theyCall" : "videoCall")}</li>
        <li className="flex items-center gap-2.5"><Globe aria-hidden="true" className="size-[18px] shrink-0" />{t("zoneTime", { city: zoneCity(zone) })}</li>
      </ul>
      {taken && <p role="alert" className="rounded-2xl bg-muted p-3 text-sm">{t(expired ? "expired" : "taken")}</p>}
    </div>, footer: <Button type="button" className={main} disabled={!start} onClick={() => setStep("who")} data-booking-next="">{t("next")}</Button> } : undefined} />;
  return <><Dialog open onOpenChange={(open) => { if (!open) close(); }}>
    {/* This window asks about typed details itself. */}
    <DialogContent dirty={false} showCloseButton={false} aria-describedby={undefined} data-booking-flow={step} data-accent-action=""
      className={cn("flex max-h-dvh flex-col gap-0 overflow-y-auto p-0 max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none sm:max-h-[92dvh]",
        columns ? "sm:max-w-[63rem] sm:rounded-3xl" : "sm:max-w-lg", step === "done" && "bg-background", !bare && "max-sm:bg-[var(--hv-header)]")}>
      {bare || columns ? <DialogTitle className="sr-only">{t("book")}</DialogTitle> : <>
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <div className="shrink-0 sm:hidden"><PhoneDetailHeader strong title={title} backLabel={t("back")} onBack={back} /></div>
        <div className="hidden items-center gap-2 p-3 pb-0 sm:flex">
          {step === "who" ? <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={t("back")} onClick={back}><ArrowLeft aria-hidden="true" /></Button> : <span className="size-11" />}
          <p aria-hidden="true" className="min-w-0 flex-1 truncate text-center text-lg font-semibold">{title}</p>
          <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={t("close")} onClick={close}><X aria-hidden="true" /></Button>
        </div>
      </>}
      {columns && <Button type="button" variant="ghost" size="icon" className="absolute end-4 top-4 z-10 size-11 rounded-full bg-muted" aria-label={t("close")} onClick={close}><X aria-hidden="true" /></Button>}
      <div className={cn("flex flex-1 flex-col gap-4", !columns && step !== "code" && "p-4", !bare && !columns && "rounded-t-[26px] bg-background", step === "done" && "justify-center px-6")}>
      {failed ? <p role="alert" className="py-10 text-center text-muted-foreground">{t("notAvailable")}</p>
        : lost ? <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center text-muted-foreground" data-booking-lost="">{v("failed")}<Button type="button" variant="outline" className="h-11 rounded-full px-5" onClick={() => { setLost(false); setAsked((value) => value + 1); }}>{v("retry")}</Button></div>
        : !offer || !host || !kind ? <div className="space-y-3" aria-busy="true"><Skeleton className="h-72" /><Skeleton className="h-24" /></div>
          : step === "day" ? (none ? <div className="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center" data-booking-none="">
            <Illustration name="emptyTimes" size="lg" /><h2 className="text-[25px] font-semibold tracking-tight">{t("noneTitle")}</h2><p className="text-muted-foreground">{t("noneLine")}</p>
            <Button type="button" className={main} onClick={onClose}>{t("backTo", { ministry })}</Button></div>
            : columns ? picker : <>
              {taken && <p role="alert" className="rounded-2xl bg-muted p-3 text-sm">{t(expired ? "expired" : "taken")}</p>}
              {picker}
              <div className="sticky bottom-0 -mx-4 mt-auto -mb-4 shrink-0 bg-background p-4"><Button type="button" className={main} disabled={!start} onClick={() => setStep("who")} data-booking-next="">{t("next")}</Button></div>
            </>)
            : step === "who" && start ? <form className="flex flex-col gap-4" noValidate onSubmit={(event) => { event.preventDefault(); if (ready) void book(); }}>
              <div className={cn(bookingCard, "flex items-center gap-3 px-4 py-3.5")}>
                <span aria-hidden="true" className="grid h-14 w-[52px] shrink-0 place-content-center rounded-[15px] bg-primary/10 text-center leading-none text-primary">
                  <span className="text-xs font-semibold">{format.dateTime(dayPrint(zoneDay(start, zone)), { month: "short", timeZone: "UTC" })}</span><span className="text-[22px] font-bold">{format.dateTime(dayPrint(zoneDay(start, zone)), { day: "numeric", timeZone: "UTC" })}</span></span>
                <div className="min-w-0"><p className="font-semibold">{t("whenRange", { day: format.dateTime(dayPrint(zoneDay(start, zone)), { weekday: "long", timeZone: "UTC" }), ...span(start, kind.minutes) })}</p>
                  <p className="text-sm text-muted-foreground">{t("kindWith", { kind: kind.name, name: host.name })}</p></div>
              </div>
              <Field><FieldLabel htmlFor="booking-name" className="text-[15px]!">{t("name")}</FieldLabel><Input id="booking-name" autoComplete="name" className={field} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} /></Field>
              <Field><FieldLabel htmlFor="booking-email" className="text-[15px]!">{t("email")}</FieldLabel><Input id="booking-email" type="email" autoComplete="email" className={field} maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></Field>
              {kind.place === "phone" && <Field><FieldLabel htmlFor="booking-phone" className="text-[15px]!">{t("phone")}</FieldLabel><Input id="booking-phone" type="tel" autoComplete="tel" className={field} maxLength={40} value={phone} onChange={(event) => setPhone(event.target.value)} /></Field>}
              <Field><FieldLabel htmlFor="booking-note" className="text-[15px]!">{t("note")} <span className="font-normal text-muted-foreground">{t("optional")}</span></FieldLabel><Textarea id="booking-note" rows={3} maxLength={1000} className={cn(field, "h-auto py-3.5")} placeholder={t("noteHint")} value={note} onChange={(event) => setNote(event.target.value)} /></Field>
              <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="sr-only" value={trap} onChange={(event) => setTrap(event.target.value)} />
              {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
              <Button type="submit" className={main} disabled={!ready || busy} data-booking-submit="">{t("bookTime")}</Button>
              <p className="text-center text-sm text-muted-foreground">{t("use", { ministry })}</p>
            </form>
              : step === "code" ? <SignInSteps step="code" email={email.trim()} onEmail={setEmail} onSend={() => undefined} code={code} onCode={(value) => { setCode(value); setInvalid(false); }}
                onComplete={(value) => void confirm(value)} onResend={() => void resend()} onChangeEmail={() => setStep("who")} resendAt={resendAt} busy={busy} invalid={invalid} error={codeError} />
                : booking && <BookingDone booking={booking} zone={zone} />}
      </div>
    </DialogContent>
  </Dialog>
    <ConfirmDialog open={leaving} onOpenChange={setLeaving} title={u("discardTitle")} description={u("discardBody")} cancelLabel={u("keepEditing")} confirmLabel={u("discard")} onConfirm={onClose} />
  </>;
}
