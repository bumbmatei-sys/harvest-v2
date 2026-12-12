"use client";
import { errorMessage } from "@/i18n/messages";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { authClient } from "@/lib/auth-client";
import { forgetOthersAfterSignIn } from "@/lib/offline-files";
import { forgetBibleDataAfterSignIn } from "@/lib/bible/device-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { ButtonGroup } from "@/components/ui/button-group";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ThemeControls } from "@/components/theme-controls";
import { Wheat } from "lucide-react";
import { useHydrated } from "@/hooks/use-hydrated";
// Discover (and the staff review page, which asks for a fresh sign-in) are also safe return paths: fixed paths with a plain query string.
const discoverReturn=/^\/(?:discover|platform\/discover)(?:\?[a-z0-9=&%_.+-]{0,200})?$/i;
const communityReturn=/^(?:\/communities\/[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])(?:\?(?:invite=[a-f0-9]{64}|qr=(?:[a-f0-9]{32}|[0-9A-HJKMNP-TV-Z]{12})))?|\/campaign-invitations\/[A-Za-z0-9_-]{43})$/;
// A free course or download page (and a course's lessons) may also be a return path: the learner signs in and lands where they started.
// The account deletion screen asks for a fresh sign-in and returns there.
const accountReturn=/^\/account\/delete$/;
// A ministry invitation returns to its fixed page; the token waits in this tab's session storage, never in the address.
const invitationReturn=/^\/invitations\/accept$/;
const catalogReturn=/^\/(?:courses|products)\/[a-z0-9][a-z0-9-]{1,58}[a-z0-9](?:\/learn)?$/;
export default function SignIn() {
  const t = useTranslations("AppSignInPage");
  const hydrated = useHydrated();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [codeInvalid, setCodeInvalid] = useState(false);
  async function send() {
    setBusy(true); setError(""); setMessage(""); setCodeInvalid(false);
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
      if (result.error) setError(errorMessage(result.error, "AppSignInPage.couldNotSendYourCode"));
      else { setSent(true); setMessage(t("checkYourEmailForASixDigitCode")); }
    } catch { setError(t("couldNotConnectPleaseTryAgain")); }
    finally { setBusy(false); }
  }
  async function verify(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setCodeInvalid(false);
    try {
      const result = await authClient.signIn.emailOtp({ email, otp });
      if (result.error) { setError(errorMessage(result.error, "AppSignInPage.checkYourCodeAndTryAgain")); setCodeInvalid(true); }
      else {
        // A shared device: delete other people's offline Library copies now, not only when this person opens the Library.
        await forgetOthersAfterSignIn(result.data);
        forgetBibleDataAfterSignIn(result.data);
        // Start a fresh document after the session cookie changes. Overlapping
        // replace/refresh transitions can remount the signed-out route.
        if(new URLSearchParams(window.location.search).get("connect")==="1"){
          const continuation=await fetch("/api/connect/invitations/continuation",{cache:"no-store"}).then(r=>r.ok?r.json():null).catch(()=>null);
          window.location.replace(continuation?.next==="/connect/claim"?"/connect/claim":"/account/welcome");
        }else{
          const query=new URLSearchParams(window.location.search),next=query.get("next");
          // Only a community page (optionally with its invitation), a Discover page or a catalogue page may be a return path, never an arbitrary URL.
          window.location.replace(next&&(communityReturn.test(next)||discoverReturn.test(next)||catalogReturn.test(next)||accountReturn.test(next)||invitationReturn.test(next))?next:query.get("personal")==="1"?"/account/welcome":"/workspaces");
        }
      }
    } catch { setError(t("couldNotConnectPleaseTryAgain")); }
    finally { setBusy(false); }
  }
  // overflow-x-clip: input-otp widens its invisible input by 40px for a password manager badge and rechecks the room on a timer, so right after a
  // rotation or resize it can reach past a phone's edge for a moment; clipping at the page keeps the badge room inside the card.
  return <main className="flex min-h-dvh items-center justify-center overflow-x-clip pt-[max(1.5rem,env(safe-area-inset-top))] pr-[max(1.5rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(1.5rem,env(safe-area-inset-left))]">
    <div className="absolute right-5 top-5"><ThemeControls touchTargets /></div>
    <Card className="w-full max-w-sm">
      <CardHeader><p className="mb-6 flex items-center gap-2 text-lg font-semibold"><Wheat className="size-6" aria-hidden="true" />{t("harvest")}</p><CardTitle><h1 className="text-page-title font-semibold leading-tight tracking-[-0.7px]">{t("signInToHarvest")}</h1></CardTitle><CardDescription>{t("enterYourEmailToReceiveASignIn")}</CardDescription></CardHeader>
      <CardContent className="space-y-5">
        {error && <Alert id="sign-in-error" variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        {message && <Alert id="sign-in-status" role="status"><AlertDescription>{message}</AlertDescription></Alert>}
        <form className="space-y-4" onSubmit={sent ? verify : (event) => { event.preventDefault(); void send(); }}>
          <FieldGroup>
            <Field><FieldLabel htmlFor="email">{t("emailAddress")}</FieldLabel><Input className="min-h-11" id="email" type="email" autoComplete="email" required disabled={!hydrated || busy} value={email} readOnly={sent} onChange={(e) => setEmail(e.target.value)} /></Field>
            {sent && <Field data-invalid={codeInvalid}>
              <FieldLabel htmlFor="code">{t("sixDigitCode")}</FieldLabel>
              <InputOTP id="code" inputMode="numeric" autoComplete="one-time-code" pattern={REGEXP_ONLY_DIGITS} minLength={6} maxLength={6} required disabled={busy} value={otp} onChange={setOtp} aria-invalid={codeInvalid} aria-describedby={[message && "sign-in-status", codeInvalid && "sign-in-error"].filter(Boolean).join(" ") || undefined}>
                <InputOTPGroup>
                  {Array.from({ length: 6 }, (_, index) => <InputOTPSlot className="min-h-11" key={index} index={index} aria-invalid={codeInvalid} />)}
                </InputOTPGroup>
              </InputOTP>
            </Field>}
            <Button className="min-h-11 w-full" disabled={!hydrated || busy || (sent && otp.length !== 6)}>{busy ? t("pleaseWait") : sent ? t("signIn") : t("sendSignInCode")}</Button>
          </FieldGroup>
        </form>
        {sent && <ButtonGroup aria-label={t("signInOptions")}><Button className="min-h-11" variant="outline" disabled={busy} onClick={() => void send()}>{t("resendCode")}</Button><Button className="min-h-11" variant="ghost" disabled={busy} onClick={() => { setSent(false); setOtp(""); setMessage(""); setError(""); setCodeInvalid(false); }}>{t("changeEmail")}</Button></ButtonGroup>}
      </CardContent>
    </Card>
  </main>;
}
