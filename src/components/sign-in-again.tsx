"use client";
import { createContext, useContext, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Spinner } from "@/components/ui/spinner";
import { useSignInLimit } from "@/components/sign-in/use-sign-in-limit";
import { authClient } from "@/lib/auth-client";
import { useVisualViewport } from "@/hooks/use-visual-viewport";
import { RESEND_SECONDS } from "@/lib/resend-seconds";
import { requestError } from "@/i18n/errors";
import { backAgain, hostSignInAgain, isSamePerson, setPagePerson, signInAgain, signInNeeded, watchSignInNeeded, whoIsSignedIn } from "@/lib/session-held";
import "@/components/sign-in/sign-in-steps.css";

const noWatch = () => () => {};
// Set where a shell already shows the line for everything inside it, so it is said once.
const SaidAbove = createContext(false);

/** A shell's place for the line, above its content: the screens inside keep their own error back while it shows. */
export function SignInAgainArea({ children }: { children?: React.ReactNode }) {
  return <><SignInAgainLine /><SaidAbove.Provider value>{children}</SaidAbove.Provider></>;
}

type Lines = { add: (id: string, fallback: boolean) => () => void; watch: (listener: () => void) => () => void; chosen: () => string | undefined };
const OneLine = createContext<Lines | null>(null);
function lines(): Lines {
  const mounted: { id: string; fallback: boolean }[] = [], listeners = new Set<() => void>();
  const tell = () => listeners.forEach((listener) => listener());
  return {
    add(id, fallback) { const line = { id, fallback }; mounted.push(line); tell(); return () => { mounted.splice(mounted.indexOf(line), 1); tell(); }; },
    watch(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    chosen: () => (mounted.find((line) => !line.fallback) ?? mounted[0])?.id,
  };
}

/** A window with several places for the line says it once: by the first of them, and at its `fallback` place only when it has no other. */
export function SignInAgainOnce({ children }: { children: React.ReactNode }) {
  const [all] = useState(lines);
  return <OneLine.Provider value={all}>{children}</OneLine.Provider>;
}

/** While a save waits for a sign-in, this line stands where the screen's own error would, with the way back. Otherwise the screen's own shows. */
export function SignInAgainLine({ children, fallback = false }: { children?: React.ReactNode; fallback?: boolean }) {
  const t = useTranslations("SignInAgain"), needed = useSyncExternalStore(watchSignInNeeded, signInNeeded, () => false);
  const saidAbove = useContext(SaidAbove), once = useContext(OneLine), id = useId();
  useEffect(() => once?.add(id, fallback), [once, id, fallback]);
  const mine = useSyncExternalStore(once?.watch ?? noWatch, () => !once || once.chosen() === id, () => true);
  if (!needed) return children ?? null;
  if (saidAbove || !mine) return null;
  return <Alert variant="destructive" role="alert" data-sign-in-line=""><AlertDescription className="flex flex-wrap items-center justify-between gap-2">{t("line")}
    <Button type="button" variant="outline" className="min-h-11 text-foreground" onClick={() => void signInAgain()}>{t("signIn")}</Button></AlertDescription></Alert>;
}

/** The fresh sign-in, in a window over the page: a code by email, typed right here. There is nowhere else to go and nothing to come back from. */
export function SignInAgainHost({ person }: { person: { id: string; email: string } | null }) {
  // Only in the browser: on the server this module is shared by every request.
  if (typeof window !== "undefined") setPagePerson(person);
  const t = useTranslations("SignInAgain"), steps = useTranslations("SignInSteps"), limit = useSignInLimit(), [limited, setLimited] = useState("");
  const [open, setOpen] = useState(false), [email, setEmail] = useState("");
  const [sent, setSent] = useState(false), [code, setCode] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState<"send" | "wait" | "code" | "other" | "limit" | null>(null);
  // When a new code may be asked for, and the clock that counts down to it.
  const [resendAt, setResendAt] = useState(0), [now, setNow] = useState(() => Date.now()), codeField = useRef<HTMLInputElement>(null);
  // A new code was refused for now: one already in the inbox can still be typed.
  const [fromInbox, setFromInbox] = useState(false);
  const view = useVisualViewport(open), wait = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const answer = useRef<((back: boolean) => void) | null>(null), typing = useRef<HTMLElement | null>(null), place = useRef<Range | null>(null);
  const needed = useSyncExternalStore(watchSignInNeeded, signInNeeded, () => false);
  function close(back: boolean) { setOpen(false); answer.current?.(back); answer.current = null; }
  // Where the cursor was last in a text, to put it back there afterwards.
  useEffect(() => {
    const note = (event: FocusEvent) => { const field = event.target; if (field instanceof HTMLElement && field.matches("textarea,input,[contenteditable=true]") && !field.closest("[data-sign-in-window]")) typing.current = field; };
    // In a document the place in the text is the browser's selection, which the window's code boxes take over: it is noted on the way out.
    const leave = (event: FocusEvent) => {
      const selection = window.getSelection();
      if (event.target === typing.current && typing.current?.isContentEditable && selection?.rangeCount) place.current = selection.getRangeAt(0).cloneRange();
    };
    document.addEventListener("focusin", note);
    document.addEventListener("focusout", leave);
    return () => { document.removeEventListener("focusin", note); document.removeEventListener("focusout", leave); };
  }, []);
  useEffect(() => {
    hostSignInAgain((known) => new Promise<boolean>((done) => {
      answer.current = done;
      setEmail(known ?? ""); setSent(false); setFromInbox(false); setCode(""); setBusy(false); setProblem(null); setOpen(true);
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
      if (!live || now.kind !== "in" || !isSamePerson(now.id)) return;
      if (answer.current) close(true); else backAgain();
    };
    const look = () => { if (document.visibilityState === "visible" && Date.now() - asked > 5_000) void check(); };
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    const every = window.setInterval(() => void check(), 60_000);
    return () => { live = false; document.removeEventListener("visibilitychange", look); window.removeEventListener("focus", look); window.clearInterval(every); };
  }, [needed, open]);
  useEffect(() => {
    if (!open || !sent) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [open, sent]);
  // The cursor is in the boxes, also again after a wrong code.
  useEffect(() => { if (sent && !busy) codeField.current?.focus(); }, [sent, busy, problem]);
  async function send() {
    setBusy(true); setProblem(null);
    const result = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" }).catch(() => null);
    setBusy(false);
    // One code a minute for an address: said as such, and an earlier code still works.
    const early = result?.error?.status === 429 && ((result.error as { retryAfter?: number }).retryAfter ?? 60) <= 60;
    // A longer limit (this address, this network, today's mail) is said with how long to wait, as the sign-in page says it.
    const refused = !early && result?.error ? limit(result.error) : null;
    if (refused) { setLimited(refused); setProblem("limit"); if (!sent) { setSent(true); setFromInbox(true); setCode(""); } setNow(Date.now()); setResendAt(Date.now() + RESEND_SECONDS * 1000); return; }
    if (!result || (result.error && !early)) { setProblem("send"); return; }
    if (early) setProblem("wait");
    setSent(true); setFromInbox(false); setCode(""); setNow(Date.now()); setResendAt(Date.now() + RESEND_SECONDS * 1000);
  }
  async function verify(digits: string) {
    setBusy(true); setProblem(null);
    const result = await authClient.signIn.emailOtp({ email, otp: digits }).catch(() => null);
    setBusy(false);
    const refused = result?.error ? limit(result.error) : null;
    if (refused) { setLimited(refused); setProblem("limit"); setCode(""); return; }
    if (!result || result.error) {
      if (result?.error?.code === "TOO_MANY_ATTEMPTS") { setLimited(requestError(result.error)); setProblem("limit"); } else setProblem("code");
      setCode(""); return;
    }
    // Someone else's account: nothing of this page is sent in their name.
    if (!isSamePerson(result.data.user.id)) { setProblem("other"); setSent(false); return; }
    close(true);
  }
  return <AlertDialog open={open} onOpenChange={(next) => { if (!next) close(false); }} backCloses={false}>
    <AlertDialogContent data-sign-in-window="" tabIndex={-1} className="si-window overflow-y-auto"
      // In the middle of what can be seen: above a phone keyboard, not behind it.
      style={view ? { top: view.top + view.height / 2, maxHeight: view.height - 16 } : undefined}
      // No button takes the focus: a space or Enter typed on into the page must not answer the window.
      onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }}
      onCloseAutoFocus={(event) => {
        const field = typing.current, at = place.current;
        if (!field?.isConnected) return;
        event.preventDefault(); field.focus();
        if (at && field.contains(at.startContainer)) { const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(at); }
      }}>
      <AlertDialogHeader className="sm:place-items-center! sm:text-center!"><AlertDialogTitle>{t("title")}</AlertDialogTitle>
        <AlertDialogDescription>{sent ? (fromInbox ? steps.rich("fromInbox", { email, b: (chunks) => <b>{chunks}</b> }) : t("sentTo", { email })) : t(email ? "stays" : "notKnown")}</AlertDialogDescription></AlertDialogHeader>
      {problem && <Alert variant="destructive" role="alert"><AlertDescription>{problem === "limit" ? limited : t(problem === "send" ? "couldNotSend" : problem === "wait" ? "waitMinute" : problem === "code" ? "wrongCode" : "otherAccount")}</AlertDescription></Alert>}
      {sent && <div>
        <InputOTP ref={codeField} inputMode="numeric" autoComplete="one-time-code" pattern={REGEXP_ONLY_DIGITS} maxLength={6} autoFocus disabled={busy} value={code} aria-label={t("code")} aria-invalid={problem === "code"}
          containerClassName="w-full" onChange={(value: string) => { setCode(value); if (value.length === 6 && value !== code) void verify(value); }}>
          <InputOTPGroup className="si-slots">{Array.from({ length: 6 }, (_, index) => <InputOTPSlot key={index} index={index} aria-invalid={problem === "code"} />)}</InputOTPGroup></InputOTP>
        <div className="si-row justify-center!"><Button type="button" variant="link" disabled={busy || wait > 0} onClick={() => void send()}>{wait ? steps("resendIn", { n: wait }) : steps("resend")}</Button></div>
      </div>}
      <AlertDialogFooter className="sm:justify-center">
        <AlertDialogCancel size="responsive" className="rounded-full!">{t("notNow")}</AlertDialogCancel>
        {!sent && email && <Button type="button" size="responsive" className="rounded-full!" disabled={busy} onClick={() => void send()}>{busy && <Spinner decorative />}{t("sendCode")}</Button>}
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
