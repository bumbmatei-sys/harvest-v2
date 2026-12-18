/** Derived from Shadcn UI Kit item dashboard-modal26 (premium), registry retrieved 2026-12-17, approved 2026-12-17 (Sign-in page, 17 Dec 2026). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

// The sign-in code step: the email on one line with Change email, six code slots (the shared InputOTP, not the item's four), then Resend.
// The item's dialog is not used; this is its layout, shown inside the page. The sixth digit signs in on its own (onComplete); the Sign in button stays.
export function SignInCodeStep({ email, otp, busy, invalid, onOtpChange, onComplete, onChangeEmail, onResend }: {
  email: string; otp: string; busy: boolean; invalid: boolean;
  onOtpChange: (value: string) => void; onComplete: (code: string) => void; onChangeEmail: () => void; onResend: () => void;
}) {
  const t = useTranslations("AppSignInPage");
  return <div className="space-y-5">
    <div className="flex items-center justify-between gap-3 text-sm">
      {/* The live status: a screen reader hears that the code was sent, and the code field points at it. */}
      <p id="sign-in-status" role="status" className="min-w-0 break-all text-muted-foreground">{t("codeSentTo")} <span className="font-medium text-foreground">{email}</span></p>
      <Button type="button" variant="link" className="min-h-11 shrink-0 px-0" disabled={busy} onClick={onChangeEmail}>{t("changeEmail")}</Button>
    </div>
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor="code">{t("sixDigitCode")}</FieldLabel>
      <InputOTP id="code" inputMode="numeric" autoComplete="one-time-code" pattern={REGEXP_ONLY_DIGITS} minLength={6} maxLength={6} required disabled={busy} value={otp} onChange={onOtpChange} onComplete={onComplete} aria-invalid={invalid} aria-describedby={["sign-in-status", invalid && "sign-in-error"].filter(Boolean).join(" ")}>
        <InputOTPGroup>
          {Array.from({ length: 6 }, (_, index) => <InputOTPSlot className="size-11" key={index} index={index} aria-invalid={invalid} />)}
        </InputOTPGroup>
      </InputOTP>
    </Field>
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{t("didntGetIt")}</span>
      <Button type="button" variant="link" className="min-h-11 shrink-0 px-0" disabled={busy} onClick={onResend}>{t("resendCode")}</Button>
    </div>
  </div>;
}
