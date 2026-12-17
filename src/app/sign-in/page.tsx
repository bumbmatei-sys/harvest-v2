/** Derived from Shadcn UI Kit item signin-form1 (free), registry retrieved 2026-12-17, approved 2026-12-17 (Sign-in page, 17 Dec 2026). Local changes: docs/ui-sources.md. */
"use client";
import { requestError } from "@/i18n/errors";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { forgetOthersAfterSignIn } from "@/lib/offline-files";
import { forgetBibleDataAfterSignIn } from "@/lib/bible/device-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SignInCodeStep } from "@/components/sign-in/code-step";
// TODO: replace with the shared gold wheat logo component once the logo PR lands (plain gold wheat, no tile).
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
  const [error, setError] = useState("");
  const [codeInvalid, setCodeInvalid] = useState(false);
  async function send() {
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
    event?.preventDefault(); setBusy(true); setError(""); setCodeInvalid(false);
    try {
      const result = await authClient.signIn.emailOtp({ email, otp: code });
      if (result.error) { setError(requestError(result.error, { text: t("checkYourCodeAndTryAgain") })); setCodeInvalid(true); }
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
  // Phone: full screen, no card, the logo at the top and the primary button under the thumb. Desktop: a centred card with the shared shadow-soft and bg-card tokens.
  // overflow-x-clip: input-otp widens its invisible input by 40px for a password manager badge and rechecks the room on a timer, so right after a
  // rotation or resize it can reach past a phone's edge for a moment; clipping at the page keeps the badge room inside the card.
  return <main className="flex min-h-dvh flex-col items-center justify-start overflow-x-clip pt-[max(2.5rem,env(safe-area-inset-top))] pr-[max(1.5rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(1.5rem,env(safe-area-inset-left))] sm:justify-center">
    <div className="flex w-full max-w-sm flex-col gap-6 sm:rounded-xl sm:border sm:bg-card sm:px-8 sm:py-8 sm:shadow-soft">
      <div className="space-y-2">
        <p className="flex items-center gap-2 text-lg font-semibold"><Wheat className="size-6" aria-hidden="true" />{t("harvest")}</p>
        <h1 className="text-page-title font-semibold leading-tight tracking-[-0.7px]">{t("signInToHarvest")}</h1>
      </div>
      {error && <Alert id="sign-in-error" variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <form className="space-y-5" onSubmit={sent ? (event) => void verify(otp, event) : (event) => { event.preventDefault(); void send(); }}>
        <FieldGroup>
          {sent
            ? <SignInCodeStep email={email} otp={otp} busy={busy} invalid={codeInvalid}
                onOtpChange={setOtp} onComplete={(code) => { if (!busy) void verify(code); }}
                onChangeEmail={() => { setSent(false); setOtp(""); setError(""); setCodeInvalid(false); }}
                onResend={() => void send()} />
            : <Field><FieldLabel htmlFor="email">{t("emailAddress")}</FieldLabel><Input className="min-h-11" id="email" type="email" autoComplete="email" required disabled={!hydrated || busy} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>}
          <Button className="min-h-11 w-full" disabled={!hydrated || busy || (sent && otp.length !== 6)}>{busy ? t("pleaseWait") : sent ? t("signIn") : t("sendSignInCode")}</Button>
        </FieldGroup>
      </form>
    </div>
  </main>;
}
