"use client";
import { requestError } from "@/i18n/errors";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { forgetOthersAfterSignIn } from "@/lib/offline-files";
import { forgetBibleDataAfterSignIn } from "@/lib/bible/device-store";
import { SignInSteps } from "@/components/sign-in/sign-in-steps";
import { RESEND_SECONDS } from "@/lib/first-run";
import { useHydrated } from "@/hooks/use-hydrated";
import { signInDestination } from "@/lib/sign-in-destination";
import { createVerifyGuard } from "@/lib/verify-guard";
import { LegalSignUpLine } from "@/components/legal/legal-sign-up-line";
export default function SignIn() {
  const t = useTranslations("AppSignInPage");
  const hydrated = useHydrated();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [codeInvalid, setCodeInvalid] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [canGoBack, setCanGoBack] = useState(false);
  // Back appears only when there is a page of this site to go back to (the tour, or the page the person came from).
  useEffect(() => {
    const navigation = (window as { navigation?: { canGoBack?: boolean } }).navigation;
    const from = document.referrer ? new URL(document.referrer) : null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- history exists only in the browser, after the first paint.
    setCanGoBack(navigation?.canGoBack ?? (window.history.length > 1 && from?.host === window.location.host && from.pathname !== "/sign-in"));
  }, []);
  // One code check at a time: a duplicate "complete" or submit is ignored, and a superseded check never shows its error (lib/verify-guard.ts).
  const guard = useRef(createVerifyGuard()).current;
  async function send() {
    // A new code makes any running check of the old one stale: its result is never shown.
    guard.supersede();
    setBusy(true); setError(""); setCodeInvalid(false);
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
      if (result.error) setError(requestError(result.error, { text: t("couldNotSendYourCode") }));
      else { setSent(true); setOtp(""); setResendAt(Date.now() + RESEND_SECONDS * 1000); }
    } catch { setError(t("couldNotConnectPleaseTryAgain")); }
    finally { setBusy(false); }
  }
  // The code is passed in: the sixth digit signs in on its own, before the state from that keystroke has rendered.
  async function verify(code: string) {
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
  const leave = () => { guard.supersede(); setBusy(false); setSent(false); setOtp(""); setError(""); setCodeInvalid(false); };
  return <SignInSteps step={sent ? "code" : "email"} email={email} onEmail={setEmail} onSend={() => void send()} code={otp} onCode={(value) => { setOtp(value); setCodeInvalid(false); setError(""); }}
    onComplete={(code) => { void verify(code); }} onResend={() => void send()} onChangeEmail={leave} onBack={canGoBack ? () => window.history.back() : undefined}
    resendAt={resendAt} legal={<LegalSignUpLine />} busy={busy} ready={hydrated} invalid={codeInvalid} error={error} />;
}
