"use client";
/**
 * The email step and the code step of signing in, one component for /sign-in and the first-run onboarding (docs/design/reference/sign-in, 25 Dec 2026).
 * It draws and asks; the caller sends the code, checks it and decides where to go. Harvest-owned layout on the shared Button, Input, InputOTP and CalmCover.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useInvitationOnly } from "./invitation-only";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { ChevronLeft, Mail } from "lucide-react";

import { CalmCover } from "@/components/cards/calm-cover";
import { HarvestLogo } from "@/components/brand/harvest-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { validEmail } from "@/lib/first-run";
import "./sign-in-steps.css";

/** What to say when asking or checking was refused for now (429), with how long to wait; null for any other error. */
export function useSignInLimit() {
  const t = useTranslations("SignInSteps");
  return (error: { status?: number; code?: string; retryAfter?: number; retryAt?: string }) => {
    if (error.status !== 429) return null;
    if (error.code === "MAIL_TOTAL" && error.retryAt) return t("limitMail", { time: new Date(error.retryAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) });
    if (!error.retryAfter) return null;
    const minutes = Math.ceil(error.retryAfter / 60), wait = error.retryAfter < 60 ? t("seconds", { n: error.retryAfter }) : minutes < 60 ? t("minutes", { n: minutes }) : t("hours", { n: Math.ceil(minutes / 60) });
    return t(error.code === "EMAIL_LIMIT" ? "limitEmail" : "limitNetwork", { wait });
  };
}

export type SignInStepsProps = {
  step: "email" | "code";
  email: string; onEmail: (value: string) => void; onSend: () => void;
  code: string; onCode: (value: string) => void;
  /** Also the keyboard's Go key: the sixth digit signs in on its own. */ onComplete: (code: string) => void;
  onResend: () => void; onChangeEmail: () => void;
  /** When a new code may be asked for (a time in milliseconds). */ resendAt: number;
  busy: boolean;
  /** False until the page can be used. */ ready?: boolean;
  /** The code was wrong or too old: red outline on the fields. */ invalid?: boolean;
  error?: string;
  /** Only after something could not reach the server (no connection, or it failed): does that same thing again. */ onRetry?: () => void;
  /** The round back button on the email step, only when there is a page to go back to. The code step always goes back to the email. */ onBack?: () => void;
  /** Under the button on the email step. */ legal?: ReactNode;
};

/** The height the phone's keyboard leaves, so that the landscape gets lower and the field and button stay in view. */
function useVisibleHeight() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const set = () => ref.current?.style.setProperty("--si-height", `${Math.round(view.height)}px`);
    set();
    view.addEventListener("resize", set);
    return () => view.removeEventListener("resize", set);
  }, []);
  return ref;
}


export function SignInSteps(props: SignInStepsProps) {
  const { step, busy, ready = true, error = "", invalid = false } = props;
  const t = useTranslations("SignInSteps");
  const root = useVisibleHeight();
  const back = step === "code" ? props.onChangeEmail : props.onBack;
  // On a phone the round button sits on the landscape, on a computer above the title; only one of the two is shown.
  const backButton = (place: string) => back && <Button type="button" variant="ghost" size="icon" className={`si-back ${place}`} aria-label={t("back")} onClick={back}><ChevronLeft aria-hidden="true" /></Button>;
  return <main id="main-content" tabIndex={-1} ref={root} className="si" data-sign-in-step={step}>
    <div className="si-art">
      <CalmCover seed="sign-in" variant="dusk" crop="middle" className="si-land" />
      {backButton("si-back-art")}
      <span className="si-tile" aria-hidden="true"><HarvestLogo /></span>
      <span className="si-mark" aria-hidden="true"><HarvestLogo />{t("brand")}</span>
      <blockquote className="si-verse">{t("verse")}<cite>{t("verseReference")}</cite></blockquote>
    </div>
    <div className="si-main">
      <div className="si-sheet">
        <div className="si-step" key={step}>
          {backButton("si-back-step")}
          {step === "email" ? <EmailStep {...props} ready={ready} busy={busy} error={error} /> : <CodeStep {...props} ready={ready} busy={busy} error={error} invalid={invalid} />}
        </div>
      </div>
    </div>
  </main>;
}

function Problem({ text }: { text: string }) {
  return text ? <p id="sign-in-error" role="alert" className="si-problem">{text}</p> : null;
}

function EmailStep({ email, onEmail, onSend, busy, ready, error, legal }: SignInStepsProps) {
  const t = useTranslations("SignInSteps");
  return <form noValidate onSubmit={(event: FormEvent) => { event.preventDefault(); if (validEmail(email)) onSend(); }}>
    <h1 tabIndex={-1}>{t("welcome")}</h1><p className="si-lead">{t("lead")}</p>
    <label htmlFor="sign-in-email">{t("emailLabel")}</label>
    <span className="si-field"><Mail aria-hidden="true" />
      <Input id="sign-in-email" type="email" inputMode="email" autoComplete="email" autoCapitalize="off" spellCheck={false} autoFocus required disabled={!ready || busy} value={email}
        aria-describedby={error ? "sign-in-error" : undefined} onChange={(event) => onEmail(event.target.value)} /></span>
    <Problem text={error ?? ""} />
    <Button className="si-main-button" disabled={!ready || busy || !validEmail(email)}>{busy ? t("pleaseWait") : t("continue")}</Button>
    {legal}
  </form>;
}

function CodeStep({ email, code, onCode, onComplete, onResend, onChangeEmail, onRetry, resendAt, busy, invalid, error }: SignInStepsProps) {
  const t = useTranslations("SignInSteps"), invitationOnly = useInvitationOnly();
  const [now, setNow] = useState(() => Date.now());
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(timer); }, []);
  // After a wrong code the digits are selected, so typing the right one replaces them.
  useEffect(() => { if (!busy) { field.current?.focus(); if (invalid) field.current?.select(); } }, [busy, invalid]);
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));
  return <form noValidate onSubmit={(event: FormEvent) => { event.preventDefault(); if (code.length === 6) onComplete(code); }}>
    <h1 tabIndex={-1}>{t("codeTitle")}</h1>
    {/* By invitation, one line: nothing was necessarily sent, so it does not say that it was. */}
    <p className="si-lead" id="sign-in-status" role="status" data-invitation-only={invitationOnly ? "" : undefined}>{t.rich(invitationOnly ? "byInvitation" : "sentTo", { email, b: (chunks) => <b>{chunks}</b> })}</p>
    <InputOTP ref={field} id="code" inputMode="numeric" autoComplete="one-time-code" pattern={REGEXP_ONLY_DIGITS} maxLength={6} autoFocus disabled={busy} value={code}
      // Sent from the change, not from the field's "complete": that one stays silent when a whole code is pasted or filled over the six selected digits.
      onChange={(value: string) => { onCode(value); if (value.length === 6 && value !== code) onComplete(value); }}
      aria-label={t("codeLabel")} aria-invalid={invalid} aria-describedby={["sign-in-status", error && "sign-in-error"].filter(Boolean).join(" ")} containerClassName="si-code">
      <InputOTPGroup className="si-slots">{Array.from({ length: 6 }, (_, index) => <InputOTPSlot key={index} index={index} aria-invalid={invalid} />)}</InputOTPGroup>
    </InputOTP>
    <Problem text={error || (invalid ? t("invalidCode") : "")} />
    {onRetry && !busy && <Button type="button" className="si-main-button" onClick={onRetry}>{t("tryAgain")}</Button>}
    <div className="si-row">
      <Button type="button" variant="link" disabled={busy || wait > 0} onClick={onResend}>{wait ? t("resendIn", { n: wait }) : t("resend")}</Button>
      <Button type="button" variant="link" disabled={busy} onClick={onChangeEmail}>{t("changeEmail")}</Button>
    </div>
  </form>;
}
