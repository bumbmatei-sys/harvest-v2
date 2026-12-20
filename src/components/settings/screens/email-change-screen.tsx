"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccountProfile } from "@/hooks/use-account-profile";

type Step = { name: "enter" } | { name: "code"; email: string } | { name: "done"; email: string };
const failureKey = (status: number, method: "POST" | "PUT") => status === 401 ? "reauth" : status === 429 ? "tooMany" : status === 409 ? "taken" : status === 400 ? (method === "PUT" ? "wrongCode" : "invalidEmail") : "failed";

/** Account → Email address: the sign-in address, changed with a six-digit code sent to the NEW address (the server asks for a recent sign-in). */
export function EmailChangeScreen() {
  const t = useTranslations("SettingsScreens.email"), router = useRouter(), { state } = useAccountProfile();
  const [step, setStep] = useState<Step>({ name: "enter" }), [email, setEmail] = useState(""), [code, setCode] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null);
  if (state.status === "loading") return <div className="max-w-xl space-y-4" aria-busy="true"><Skeleton className="h-11 w-full" /></div>;
  const current = state.status === "ready" ? state.profile.email : "";
  async function send(method: "POST" | "PUT", body: object, next: (data: Record<string, unknown>) => void) {
    setBusy(true); setProblem(null);
    try {
      const response = await fetch("/api/account/email", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({})) as Record<string, unknown>;
      if (response.ok) next(data); else setProblem(t(failureKey(response.status, method)));
    } catch { setProblem(t("failed")); }
    finally { setBusy(false); }
  }
  const request = () => void send("POST", { email }, () => { setStep({ name: "code", email: email.trim().toLowerCase() }); setCode(""); });
  return <div className="max-w-xl space-y-5" data-settings-screen="account/email">
    <div className="space-y-1"><p className="text-xs font-medium text-muted-foreground">{t("current")}</p><p className="break-all text-sm font-medium" data-testid="current-email">{current}</p></div>
    {step.name === "enter" && <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); request(); }}>
      <Field><FieldLabel htmlFor="new-email">{t("newEmail")}</FieldLabel>
        <Input id="new-email" type="email" className="min-h-11" value={email} maxLength={254} autoComplete="email" required onChange={(event) => setEmail(event.target.value)} /></Field>
      <Button className="min-h-11" disabled={busy || !email.trim()}>{t("sendCode")}</Button>
    </form>}
    {step.name === "code" && <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void send("PUT", { email: step.email, code }, () => { setStep({ name: "done", email: step.email }); router.refresh(); }); }}>
      <p className="text-sm text-muted-foreground">{t("codeSent", { email: step.email })}</p>
      <Field><FieldLabel htmlFor="email-code">{t("code")}</FieldLabel>
        <Input id="email-code" className="min-h-11 tracking-widest" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} /></Field>
      <div className="flex flex-wrap gap-2">
        <Button className="min-h-11" disabled={busy || code.length !== 6}>{t("confirm")}</Button>
        <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => { setStep({ name: "enter" }); setProblem(null); }}>{t("change")}</Button>
        <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => void send("POST", { email: step.email }, () => setCode(""))}>{t("resend")}</Button>
      </div>
    </form>}
    {step.name === "done" && <Alert role="status"><Check aria-hidden="true" /><AlertDescription>{t("done", { email: step.email })}</AlertDescription></Alert>}
    {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
  </div>;
}
