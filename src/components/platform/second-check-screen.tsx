"use client";
import { useState } from "react";
import QRCode from "qrcode";
import { startAuthentication, startRegistration, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { useTranslations } from "next-intl";
import { HarvestLogo } from "@/components/brand/harvest-logo";
import { Illustration } from "@/components/illustration/illustration";
import { FollowSystemTheme } from "@/components/theme-controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signOut } from "@/lib/sign-out";
import { qrExportColors } from "@/lib/theme-registry";

type Step = "start" | "code" | "app" | "recovery" | "codes" | "signin";
type Failure = "wrong" | "locked" | "unavailable" | "noPasskey" | "needsLink" | "";
const big = "h-13 w-full rounded-full text-base font-semibold";
/** The drawing's grey second button. */
const quiet = `${big} bg-foreground/[0.07] text-foreground hover:bg-foreground/10`;

/** The Harvest team's second check (drawing harvest-team, `setup` and `lock`): a passkey or an authenticator code, recovery codes shown once. */
export function SecondCheckScreen({ next, passkey, authenticator, signedInFresh, setup }: { next: string; passkey: boolean; authenticator: boolean; signedInFresh: boolean; setup?: string }) {
  const t = useTranslations("StaffCheck");
  const enrolled = passkey || authenticator;
  const [step, setStep] = useState<Step>(!enrolled && !signedInFresh ? "signin" : "start");
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState<Failure>("");
  const [value, setValue] = useState(""), [app, setApp] = useState<{ secret: string; link: string; qr: string } | null>(null);
  const [codes, setCodes] = useState<string[]>([]), [copied, setCopied] = useState(false);

  async function send<T>(body: Record<string, unknown>): Promise<T | null> {
    const response = await fetch("/api/platform/second-check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const data = await response?.json().catch(() => null) as (T & { details?: { code?: string } }) | null;
    if (response?.ok && data) return data;
    if (data?.details?.code === "SIGN_IN_AGAIN") setStep("signin");
    else if (data?.details?.code === "SETUP_LINK_REQUIRED") setFailure("needsLink");
    else setFailure(response?.status === 429 ? "locked" : response?.status === 400 ? "wrong" : "unavailable");
    return null;
  }
  async function working(work: () => Promise<void>) { setBusy(true); setFailure(""); try { await work(); } finally { setBusy(false); } }
  const goOn = () => window.location.replace(next);
  /** After something was added: the recovery codes come with the first one. */
  const added = (result: { recoveryCodes: string[] | null }) => { if (result.recoveryCodes) { setCodes(result.recoveryCodes); setStep("codes"); } else goOn(); };
  const go = (to: Step) => { setStep(to); setValue(""); setFailure(""); };

  const addPasskey = () => working(async () => {
    const made = await send<{ options: PublicKeyCredentialCreationOptionsJSON }>({ action: "passkey-options", purpose: "setup" });
    if (!made) return;
    const response = await startRegistration({ optionsJSON: made.options }).catch(() => null);
    if (!response) { setFailure("noPasskey"); return; }
    const result = await send<{ recoveryCodes: string[] | null }>({ action: "passkey-add", response, setup });
    if (result) added(result);
  });
  const usePasskey = () => working(async () => {
    const made = await send<{ options: PublicKeyCredentialRequestOptionsJSON }>({ action: "passkey-options", purpose: "check" });
    if (!made) return;
    const response = await startAuthentication({ optionsJSON: made.options }).catch(() => null);
    if (!response) { setFailure("wrong"); return; }
    if (await send({ action: "passkey-check", response })) goOn();
  });
  const startApp = () => working(async () => {
    const result = await send<{ secret: string; link: string }>({ action: "authenticator-start" });
    if (result) { setApp({ ...result, qr: await QRCode.toString(result.link, { type: "svg", margin: 1, color: { dark: qrExportColors.standardInk, light: qrExportColors.background } }) }); go("app"); }
  });
  const submit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    void working(async () => {
      if (step === "app") { const result = await send<{ recoveryCodes: string[] | null }>({ action: "authenticator-add", code: value, setup }); if (result) added(result); }
      else if (await send({ action: step === "recovery" ? "recovery" : "code", code: value })) goOn();
    });
  };
  async function signInAgain() {
    if (await signOut(undefined, { force: true }).catch(() => undefined) === null) return;
    window.location.replace(`/sign-in?next=${encodeURIComponent(`/platform/check?next=${encodeURIComponent(next)}${setup ? `&setup=${setup}` : ""}`)}`);
  }
  async function leave() {
    if (await signOut(undefined, { force: true }).catch(() => undefined) === null) return;
    window.location.replace("/sign-in");
  }
  async function copy() { await navigator.clipboard.writeText(codes.join("\n")).then(() => setCopied(true), () => setFailure("unavailable")); }

  const title = step === "start" ? t(enrolled ? "lockTitle" : "setupTitle") : t(`${step === "signin" ? "signIn" : step}Title`);
  const body = step === "start" ? t(enrolled ? "lockBody" : "setupBody") : t(`${step === "signin" ? "signIn" : step}Body`);
  const field = step === "code" || step === "app" || step === "recovery";
  return <div className="flex min-h-dvh flex-col bg-background px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
    <FollowSystemTheme />
    <header className="flex items-center justify-center gap-2 py-6 text-base font-semibold lg:justify-start"><HarvestLogo className="size-6" />{t("brand")}</header>
    <main id="main-content" className="mx-auto flex w-full max-w-[440px] flex-1 flex-col items-center justify-center gap-3 pb-16 text-center">
      {(step === "start" || step === "signin") && <Illustration name={enrolled ? "teamCheck" : "ministryLock"} size="lg" />}
      <h1 className="mt-4 text-2xl font-bold tracking-tight">{title}</h1>
      <p className="max-w-xs text-base text-muted-foreground lg:max-w-none">{body}</p>
      {failure && <p role="alert" className="text-sm font-medium text-destructive">{t(failure)}</p>}
      {step === "start" && <div className="mt-2 grid w-full gap-2.5">
        {!enrolled ? <><Button type="button" className={big} disabled={busy} onClick={addPasskey}>{t("setUp")}</Button>
          <Button type="button" variant="secondary" className={quiet} disabled={busy} onClick={startApp}>{t("useApp")}</Button>
          <Button type="button" variant="ghost" className={big} disabled={busy} onClick={() => void leave()}>{t("signOut")}</Button></>
          : <>{passkey && <Button type="button" className={big} disabled={busy} onClick={usePasskey}>{t("usePasskey")}</Button>}
            {authenticator && <Button type="button" variant={passkey ? "secondary" : "default"} className={passkey ? quiet : big} disabled={busy} onClick={() => go("code")}>{t(passkey ? "useCode" : "useCodeOnly")}</Button>}
            <Button type="button" variant="ghost" className={big} disabled={busy} onClick={() => go("recovery")}>{t("useRecovery")}</Button></>}
      </div>}
      {field && <form onSubmit={submit} className="mt-2 grid w-full gap-2.5">
        {step === "app" && app && <>
          {/* A computer scans the code with a phone; a phone opens its own app. */}
          <div role="img" aria-label={t("qrLabel")} className="mx-auto hidden w-52 overflow-hidden rounded-2xl shadow-soft lg:block [&>svg]:block [&>svg]:size-full" data-setup-qr="" dangerouslySetInnerHTML={{ __html: app.qr }} />
          <Button asChild variant="secondary" className={`${quiet} lg:hidden`}><a href={app.link}>{t("appLink")}</a></Button>
          <div className="rounded-2xl bg-card p-3 shadow-soft"><span className="block text-xs text-muted-foreground">{t("key")}</span>
            <code className="block font-mono text-sm break-all select-all" data-setup-key="">{app.secret}</code></div></>}
        <Label htmlFor="second-check-value" className="sr-only">{t(step === "recovery" ? "recoveryLabel" : "codeLabel")}</Label>
        <Input id="second-check-value" value={value} onChange={(event) => setValue(event.target.value)} autoFocus required placeholder={t(step === "recovery" ? "recoveryLabel" : "codeLabel")}
          {...(step === "recovery" ? { autoComplete: "off", autoCapitalize: "characters", maxLength: 20 } : { inputMode: "numeric" as const, autoComplete: "one-time-code", pattern: "\\d{6}", maxLength: 6 })}
          className="h-13 rounded-full text-center text-lg tracking-widest" />
        <Button type="submit" className={big} disabled={busy}>{t("continue")}</Button>
        <Button type="button" variant="ghost" className={big} disabled={busy} onClick={() => go("start")}>{t("back")}</Button>
      </form>}
      {step === "codes" && <div className="mt-2 grid w-full gap-2.5">
        <ul className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-2xl bg-card p-4 font-mono text-sm shadow-soft" data-recovery-codes="">{codes.map((code) => <li key={code}>{code}</li>)}</ul>
        <Button type="button" variant="secondary" className={quiet} onClick={() => void copy()}>{t(copied ? "copied" : "copy")}</Button>
        <Button type="button" className={big} onClick={goOn}>{t("saved")}</Button>
      </div>}
      {step === "signin" && <div className="mt-2 grid w-full gap-2.5"><Button type="button" className={big} onClick={() => void signInAgain()}>{t("signInAction")}</Button></div>}
    </main>
  </div>;
}
