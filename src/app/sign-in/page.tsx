/** Derived from Shadcn UI Kit item signin-form1 (free), registry retrieved 2026-12-17, approved 2026-12-17 (Sign-in page, 17 Dec 2026). Local changes: docs/ui-sources.md. */
"use client";
import { requestError } from "@/i18n/errors";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { forgetOthersAfterSignIn } from "@/lib/offline-files";
import { forgetBibleDataAfterSignIn } from "@/lib/bible/device-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SignInCodeStep } from "@/components/sign-in/code-step";
import { useHydrated } from "@/hooks/use-hydrated";
import { signInDestination } from "@/lib/sign-in-destination";
import { createVerifyGuard } from "@/lib/verify-guard";
import { LegalSignUpLine } from "@/components/legal/legal-sign-up-line";
import { HarvestLogo } from "@/components/brand/harvest-logo";
export default function SignIn() {
  const t = useTranslations("AppSignInPage");
  const hydrated = useHydrated();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [codeInvalid, setCodeInvalid] = useState(false);
  // One code check at a time: a duplicate "complete" or submit is ignored, and a superseded check never shows its error (lib/verify-guard.ts).
  const guard = useRef(createVerifyGuard()).current;
  async function send() {
    // A new code makes any running check of the old one stale: its result is never shown.
    guard.supersede();
    setBusy(true); setError(""); setCodeInvalid(false);
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
      if (result.error) setError(requestError(result.error, { text: t("couldNotSendYourCode") }));
      else setSent(true);
    } catch { setError(t("couldNotConnectPleaseTryAgain")); }
    finally { setBusy(false); }
  }
  // The code is passed in: the sixth digit signs in on its own, before the state from that keystroke has rendered.
  async function verify(code: string, event?: React.SyntheticEvent<HTMLFormElement>) {
    event?.preventDefault();
    const ticket = guard.begin();
    if (ticket === null) return;
    setBusy(true); setError(""); setCodeInvalid(false);
    let signedIn = false;
    try {
      const result = await authClient.signIn.emailOtp({ email, otp: code });
      if (!guard.isCurrent(ticket)) return;
      if (result.error) { setError(requestError(result.error, { text: t("checkYourCodeAndTryAgain") })); setCodeInvalid(true); }
      else {
        signedIn = true;
        // A shared device: delete other people's offline Library copies now, not only when this person opens the Library.
        await forgetOthersAfterSignIn(result.data);
        forgetBibleDataAfterSignIn(result.data);
        // Start a fresh document after the session cookie changes. Overlapping
        // replace/refresh transitions can remount the signed-out route.
        if(new URLSearchParams(window.location.search).get("connect")==="1"){
          const continuation=await fetch("/api/connect/invitations/continuation",{cache:"no-store"}).then(r=>r.ok?r.json():null).catch(()=>null);
          window.location.replace(continuation?.next==="/connect/claim"?"/connect/claim":"/account/welcome");
        }else{
          // Without a safe return path the landing rule decides; `personal=1` keeps its free-app destination (see signInDestination).
          window.location.replace(signInDestination(new URLSearchParams(window.location.search)));
        }
      }
    } catch { if (guard.isCurrent(ticket)) setError(t("couldNotConnectPleaseTryAgain")); }
    finally {
      // After a success the page is leaving: the button stays disabled and the guard stays closed, so nothing can submit the used code again.
      if (!signedIn && guard.isCurrent(ticket)) { guard.end(ticket); setBusy(false); }
    }
  }
  // Phone: full screen, no card, the logo at the top and the primary button under the thumb. Desktop: a centred card with the shared shadow-soft and bg-card tokens.
  // overflow-x-clip: input-otp widens its invisible input by 40px for a password manager badge and rechecks the room on a timer, so right after a
  // rotation or resize it can reach past a phone's edge for a moment; clipping at the page keeps the badge room inside the card.
  return <main className="flex min-h-dvh flex-col items-center justify-start overflow-x-clip pt-[max(2.5rem,env(safe-area-inset-top))] pr-[max(1.5rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(1.5rem,env(safe-area-inset-left))] sm:justify-center">
    <div className="flex w-full max-w-sm flex-col gap-6 sm:rounded-xl sm:border sm:bg-card sm:px-8 sm:py-8 sm:shadow-soft">
      <div className="space-y-2">
        <p className="flex items-center gap-2 text-lg font-semibold"><HarvestLogo className="size-8" />{t("harvest")}</p>
        <h1 className="text-page-title font-semibold leading-tight tracking-[-0.7px]">{t("signInToHarvest")}</h1>
      </div>
      {error && <Alert id="sign-in-error" variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <form className="space-y-5" onSubmit={sent ? (event) => { if (otp.length !== 6) { event.preventDefault(); return; } void verify(otp, event); } : (event) => { event.preventDefault(); void send(); }}>
        <FieldGroup>
          {sent
            ? <SignInCodeStep email={email} otp={otp} busy={busy} invalid={codeInvalid}
                onOtpChange={setOtp} onComplete={(code) => { void verify(code); }}
                onChangeEmail={() => { guard.supersede(); setBusy(false); setSent(false); setOtp(""); setError(""); setCodeInvalid(false); }}
                onResend={() => void send()} />
            : <Field><FieldLabel htmlFor="email">{t("emailAddress")}</FieldLabel><Input className="min-h-11" id="email" type="email" autoComplete="email" required disabled={!hydrated || busy} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>}
          <Button className="min-h-11 w-full" disabled={!hydrated || busy || (sent && otp.length !== 6)}>{busy ? t("pleaseWait") : sent ? t("signIn") : t("sendSignInCode")}</Button>
        </FieldGroup>
      </form>
      <LegalSignUpLine />
    </div>
  </main>;
}
