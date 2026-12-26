"use client";
import { requestError } from "@/i18n/errors";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { forgetOthersAfterSignIn } from "@/lib/offline-files";
import { forgetMinistryNames } from "@/lib/sign-out-keys";
import { forgetBibleDataAfterSignIn } from "@/lib/bible/device-store";
import { SignInSteps } from "@/components/sign-in/sign-in-steps";
import { useSignInLimit } from "@/components/sign-in/use-sign-in-limit";
import { RESEND_SECONDS } from "@/lib/first-run";
import { useHydrated } from "@/hooks/use-hydrated";
import { isSafeSignInReturn, signInDestination } from "@/lib/sign-in-destination";
import { createVerifyGuard } from "@/lib/verify-guard";
import { LegalSignUpLine } from "@/components/legal/legal-sign-up-line";
/** The page this sign-in returns to, sent along so a ministry's own open link counts where sign-up is by invitation. */
function cameFrom(): Record<string, string> {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && isSafeSignInReturn(next) ? { "x-harvest-link": next } : {};
}
/** No answer, or a failure on the server's side: worth doing the same again. */
const serverFailed = (error: { status?: number }) => !error.status || error.status >= 500;
export default function SignIn() {
  const t = useTranslations("AppSignInPage");
  const hydrated = useHydrated(), limit = useSignInLimit();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [codeInvalid, setCodeInvalid] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [canGoBack, setCanGoBack] = useState(false);
  // What "Try again" does after the server could not be reached: the same check, or asking for the new code. Never one for the other.
  const [retry, setRetry] = useState<"check" | "send" | null>(null);
  // A new code was refused for now: one already in the inbox can still be typed.
  const [fromInbox, setFromInbox] = useState(false);
  // Back appears only when there is a page of this site to go back to (the tour, or the page the person came from).
  useEffect(() => {
    const navigation = (window as { navigation?: { canGoBack?: boolean } }).navigation;
    const from = document.referrer ? new URL(document.referrer) : null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- history exists only in the browser, after the first paint.
    setCanGoBack(navigation?.canGoBack ?? (window.history.length > 1 && from?.host === window.location.host && from.pathname !== "/sign-in"));
  }, []);
  // The field is disabled until the page is ready, so it cannot take the cursor on its own before that.
  useEffect(() => { if (hydrated) document.getElementById("sign-in-email")?.focus(); }, [hydrated]);
  // One code check at a time: a duplicate "complete" or submit is ignored, and a superseded check never shows its error (lib/verify-guard.ts).
  const guard = useRef(createVerifyGuard()).current;
  async function send() {
    // A new code makes any running check of the old one stale: its result is never shown.
    guard.supersede();
    setBusy(true); setError(""); setCodeInvalid(false); setRetry(null);
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in", fetchOptions: { headers: cameFrom() } });
      const refused = result.error && limit(result.error);
      if (refused) { setError(refused); if (!sent) { setSent(true); setFromInbox(true); setOtp(""); } setResendAt(Date.now() + RESEND_SECONDS * 1000); }
      else if (result.error) { setError(requestError(result.error, { text: t("couldNotSendYourCode") })); if (serverFailed(result.error)) setRetry("send"); }
      else { setSent(true); setFromInbox(false); setOtp(""); setResendAt(Date.now() + RESEND_SECONDS * 1000); }
    } catch { setError(t("couldNotConnectPleaseTryAgain")); setRetry("send"); }
    finally { setBusy(false); }
  }
  // The code is passed in: the sixth digit signs in on its own, before the state from that keystroke has rendered.
  async function verify(code: string) {
    const ticket = guard.begin();
    if (ticket === null) return;
    setBusy(true); setError(""); setCodeInvalid(false); setRetry(null);
    let signedIn = false;
    try {
      const result = await authClient.signIn.emailOtp({ email, otp: code, fetchOptions: { headers: cameFrom() } });
      if (!guard.isCurrent(ticket)) return;
      // A failure of the server says nothing about the code.
      // Refused for now says nothing about the code either.
      const refused = result.error && limit(result.error);
      if (refused) setError(refused);
      else if (result.error && serverFailed(result.error)) { setError(t("couldNotConnectPleaseTryAgain")); setRetry("check"); }
      else if (result.error) { setError(requestError(result.error, { text: t("checkYourCodeAndTryAgain") })); setCodeInvalid(true); }
      else {
        signedIn = true;
        // A shared device: delete other people's offline Library copies now, not only when this person opens the Library.
        await forgetOthersAfterSignIn(result.data);
        forgetBibleDataAfterSignIn(result.data);
        // A session that ran out was never signed out: the names this tab kept may be another person's.
        try { forgetMinistryNames(window.sessionStorage); } catch { /* blocked storage */ }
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
    } catch { if (guard.isCurrent(ticket)) { setError(t("couldNotConnectPleaseTryAgain")); setRetry("check"); } }
    finally {
      // After a success the page is leaving: the button stays disabled and the guard stays closed, so nothing can submit the used code again.
      if (!signedIn && guard.isCurrent(ticket)) { guard.end(ticket); setBusy(false); }
    }
  }
  const leave = () => { guard.supersede(); setBusy(false); setSent(false); setFromInbox(false); setOtp(""); setError(""); setCodeInvalid(false); setRetry(null); };
  return <SignInSteps step={sent ? "code" : "email"} email={email} onEmail={setEmail} onSend={() => void send()} code={otp} onCode={(value) => { setOtp(value); setCodeInvalid(false); setError(""); setRetry(null); }}
    fromInbox={fromInbox} onComplete={(code) => { void verify(code); }} onResend={() => void send()} onChangeEmail={leave} onBack={canGoBack ? () => window.history.back() : undefined}
    resendAt={resendAt} onRetry={retry === "check" ? () => void verify(otp) : retry === "send" && sent ? () => void send() : undefined} legal={<LegalSignUpLine />} busy={busy} ready={hydrated} invalid={codeInvalid} error={error} />;
}
