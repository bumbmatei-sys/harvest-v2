"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import { validEmail } from "@/lib/first-run";
import { backAgain, hostSignInAgain, isSamePerson, signInAgain, signInNeeded, watchSignInNeeded, whoIsSignedIn } from "@/lib/session-held";

/** While a save waits for a sign-in, this line stands where the screen's own error would, with the way back. Otherwise the screen's own shows. */
export function SignInAgainLine({ children }: { children?: React.ReactNode }) {
  const t = useTranslations("SignInAgain"), needed = useSyncExternalStore(watchSignInNeeded, signInNeeded, () => false);
  if (!needed) return children ?? null;
  return <Alert variant="destructive" role="alert" data-sign-in-line=""><AlertDescription className="flex flex-wrap items-center justify-between gap-2">{t("line")}
    <Button type="button" variant="outline" className="min-h-11 text-foreground" onClick={() => void signInAgain()}>{t("signIn")}</Button></AlertDescription></Alert>;
}

/** The fresh sign-in, in a window over the page: a code by email, typed right here. There is nowhere else to go and nothing to come back from. */
export function SignInAgainHost() {
  const t = useTranslations("SignInAgain");
  const [open, setOpen] = useState(false), [email, setEmail] = useState(""), [fixed, setFixed] = useState(false);
  const [sent, setSent] = useState(false), [code, setCode] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState<"send" | "code" | "other" | null>(null);
  const answer = useRef<((back: boolean) => void) | null>(null), typing = useRef<HTMLElement | null>(null);
  const needed = useSyncExternalStore(watchSignInNeeded, signInNeeded, () => false);
  function close(back: boolean) { setOpen(false); answer.current?.(back); answer.current = null; }
  // Where the cursor was last in a text, to put it back there afterwards.
  useEffect(() => {
    const note = (event: FocusEvent) => { const field = event.target; if (field instanceof HTMLElement && field.matches("textarea,input,[contenteditable=true]") && !field.closest("[data-sign-in-window]")) typing.current = field; };
    document.addEventListener("focusin", note);
    return () => document.removeEventListener("focusin", note);
  }, []);
  useEffect(() => {
    hostSignInAgain((known) => new Promise<boolean>((done) => {
      answer.current = done;
      setEmail(known ?? ""); setFixed(Boolean(known)); setSent(false); setCode(""); setBusy(false); setProblem(null); setOpen(true);
    }));
    return () => hostSignInAgain(null);
  }, []);
  // Signed in somewhere else meanwhile: seen when the page is looked at again, and otherwise once a minute at most.
  useEffect(() => {
    if (!needed && !open) return;
    let live = true, asked = Date.now();
    const check = async () => {
      asked = Date.now();
      const now = await whoIsSignedIn();
      if (!live || now.kind !== "in" || !await isSamePerson(now.id)) return;
      if (answer.current) close(true); else backAgain();
    };
    const look = () => { if (document.visibilityState === "visible" && Date.now() - asked > 5_000) void check(); };
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    const every = window.setInterval(() => void check(), 60_000);
    return () => { live = false; document.removeEventListener("visibilitychange", look); window.removeEventListener("focus", look); window.clearInterval(every); };
  }, [needed, open]);
  async function send() {
    setBusy(true); setProblem(null);
    const result = await authClient.emailOtp.sendVerificationOtp({ email: email.trim(), type: "sign-in" }).catch(() => null);
    setBusy(false);
    if (!result || result.error) { setProblem("send"); return; }
    setSent(true); setCode("");
  }
  async function verify(digits: string) {
    setBusy(true); setProblem(null);
    const result = await authClient.signIn.emailOtp({ email: email.trim(), otp: digits }).catch(() => null);
    setBusy(false);
    if (!result || result.error) { setProblem("code"); setCode(""); return; }
    // Someone else's account: nothing of this page is sent in their name.
    if (!await isSamePerson(result.data.user.id)) { setProblem("other"); setSent(false); setFixed(false); return; }
    close(true);
  }
  return <AlertDialog open={open} onOpenChange={(next) => { if (!next) close(false); }} backCloses={false}>
    <AlertDialogContent data-sign-in-window="" tabIndex={-1}
      // No button takes the focus: a space or Enter typed on into the page must not answer the window.
      onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }}
      onCloseAutoFocus={(event) => { if (typing.current?.isConnected) { event.preventDefault(); typing.current.focus(); } }}>
      <AlertDialogHeader className="sm:place-items-center! sm:text-center!"><AlertDialogTitle>{t("title")}</AlertDialogTitle>
        <AlertDialogDescription>{sent ? t("sentTo", { email }) : t("stays")}</AlertDialogDescription></AlertDialogHeader>
      {problem && <Alert variant="destructive" role="alert"><AlertDescription>{t(problem === "send" ? "couldNotSend" : problem === "code" ? "wrongCode" : "otherAccount")}</AlertDescription></Alert>}
      {!fixed && !sent && <Input type="email" autoComplete="email" className="min-h-11" aria-label={t("email")} value={email} onChange={(event) => setEmail(event.target.value)} />}
      {sent && <InputOTP inputMode="numeric" autoComplete="one-time-code" pattern={REGEXP_ONLY_DIGITS} maxLength={6} autoFocus disabled={busy} value={code} aria-label={t("code")}
        containerClassName="justify-center" onChange={(value: string) => { setCode(value); if (value.length === 6 && value !== code) void verify(value); }}>
        <InputOTPGroup>{Array.from({ length: 6 }, (_, index) => <InputOTPSlot key={index} index={index} className="size-11" />)}</InputOTPGroup></InputOTP>}
      <AlertDialogFooter className="sm:justify-center">
        <AlertDialogCancel size="responsive" className="rounded-full!">{t("notNow")}</AlertDialogCancel>
        {!sent && <Button type="button" size="responsive" className="rounded-full!" disabled={busy || !validEmail(email.trim())} onClick={() => void send()}>{busy && <Spinner decorative />}{t("sendCode")}</Button>}
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
