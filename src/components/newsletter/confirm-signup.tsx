/** Harvest-owned: the page a sign-up confirmation link opens, on the screens every public form has (VisitorFrame). No new kit code. */
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { FormArt } from "@/components/forms/form-art";
import { Heading, Line, Logo, logoOf, mainButton, type Manifest } from "@/components/forms/hosted-form";
import { VisitorFrame } from "@/components/forms/visitor-frame";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const filled = cn(mainButton, "bg-foreground text-background hover:bg-foreground/90 hover:text-background");

export function ConfirmSignup({ email, token, form }: { email: string; token: string; /** The sign-up form's address, "" on an older link. */ form: string }) {
  const t = useTranslations("NewsletterForms.confirm"), visitor = useTranslations("HostedForm");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "failed">("idle");
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const valid = /^[^\s@]+@[^\s@]+$/.test(email) && /^[A-Za-z0-9_-]{43}$/.test(token);
  // Whose sign-up it is, from the public form. Without it (retired, closed, busy) the page still confirms.
  useEffect(() => {
    if (!form) return;
    let live = true;
    void fetch(`/api/f/${encodeURIComponent(form)}`, { headers: { Accept: "application/json" } })
      .then(async (response) => { const data = response.ok ? await response.json() as Manifest : null; if (live && data?.newsletter) setManifest(data); })
      .catch(() => {});
    return () => { live = false; };
  }, [form]);
  async function confirm() {
    setState("busy");
    try {
      const response = await fetch("/api/newsletter/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, token }) });
      setState(response.ok ? "sent" : "failed");
    } catch { setState("failed"); }
  }
  const page = manifest?.ministry, name = manifest?.ministryName;
  const home = <Button asChild className={cn(filled, "mt-7.5")}>{page ? <a href={`/@${encodeURIComponent(page.handle)}`}>{visitor("visit")}</a> : <Link href="/">{t("home")}</Link>}</Button>;

  if (!valid) return <VisitorFrame screen="closed" variant="dusk" over={<FormArt kind="closed" />}>
    <div role="status" data-confirm-invalid="" className="text-center">
      <Heading>{t("invalidTitle")}</Heading><Line>{t("invalidBody")}</Line>
      {manifest ? <Button asChild className={cn(filled, "mt-7.5")}><a href={`/subscribe/${encodeURIComponent(form)}`}>{t("signUpAgain")}</a></Button> : home}
    </div>
  </VisitorFrame>;
  if (state === "sent") return <VisitorFrame screen="thanks" over={<FormArt kind="thanks" />}>
    <div role="status" data-confirm-done="" className="text-center">
      <Heading>{t("doneTitle")}</Heading><Line>{t("doneBody")}</Line>
      {home}
    </div>
  </VisitorFrame>;
  return <VisitorFrame screen="form" over={manifest && <Logo {...logoOf(manifest)} className="size-20 text-lg ring-4 ring-background sm:ring-card" />}>
    <div className="flex flex-col items-center gap-2 text-center">
      {name && <p className="text-sm font-medium break-words text-muted-foreground" data-confirm-ministry="">{name}</p>}
      <h1 className="text-2xl font-bold tracking-tight text-balance">{t("title")}</h1>
      {state === "failed" && <p role="alert" className="text-sm text-destructive">{t("failed")}</p>}
      <Button type="button" className={cn(filled, "mt-4")} disabled={state === "busy"} onClick={() => void confirm()} data-confirm-button="">{t("button")}</Button>
    </div>
  </VisitorFrame>;
}
