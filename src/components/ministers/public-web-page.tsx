"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useHydrated } from "@/hooks/use-hydrated";
import { bioPath, handleProblem } from "@/lib/link-in-bio";

type Address = { handle: string | null; locked: boolean; webPage: boolean };

/** The person's own page on the open web: an address, and a switch that is off until they confirm it. */
export function PublicWebPage({ initial, publicProfile, linkBase }: { initial: Address; publicProfile: boolean; linkBase: string }) {
  const t = useTranslations("MinisterProfile"), router = useRouter(), hydrated = useHydrated();
  const [address, setAddress] = useState(initial), [handle, setHandle] = useState(initial.handle ?? "");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [asking, setAsking] = useState(false), [copied, setCopied] = useState(false);
  // Leaving "public" switches the page off in the database, so it never shows as on here.
  const on = publicProfile && address.webPage;

  async function send(path: string, body: unknown) {
    setBusy(true); setError(""); setCopied(false);
    try {
      const response = await fetch(path, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (response.status === 401) { router.replace("/sign-in?personal=1"); return; }
      if (!response.ok) { setError(t(response.status === 409 && path.endsWith("public-address") ? "web.taken" : "web.failed")); return; }
      const next = await response.json() as Address;
      setAddress(next); setHandle(next.handle ?? "");
    } catch { setError(t("web.failed")); }
    finally { setBusy(false); }
  }
  function saveAddress(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = handle.trim().toLowerCase();
    if (handleProblem(value)) { setError(t(handleProblem(value) === "reserved" ? "web.taken" : "web.invalid")); return; }
    void send("/api/account/public-address", { handle: value });
  }
  async function copy() {
    await navigator.clipboard.writeText(`${linkBase}${encodeURIComponent(address.handle!)}`);
    setCopied(true);
  }

  return <Card className="py-4" data-public-web-page=""><CardContent className="space-y-4 px-4">
    <h2 className="text-sm font-medium">{t("web.title")}</h2>
    <form onSubmit={saveAddress} noValidate className="flex flex-wrap items-end gap-2">
      <Field className="min-w-0 flex-1"><FieldLabel htmlFor="web-address">{t("web.address")}</FieldLabel>
        <div className="flex items-center gap-1"><span aria-hidden="true" className="text-muted-foreground">{bioPath("")}</span>
          <Input id="web-address" className="min-h-11" maxLength={30} autoCapitalize="none" autoCorrect="off" spellCheck={false}
            value={handle} disabled={!hydrated || busy || address.locked} onChange={(event) => { setError(""); setHandle(event.target.value); }} /></div></Field>
      {!address.locked && <Button type="submit" variant="outline" className="min-h-11" disabled={!hydrated || busy || !handle.trim() || handle.trim().toLowerCase() === address.handle}>{t("web.saveAddress")}</Button>}
    </form>
    {address.locked && <p className="text-xs text-muted-foreground">{t("web.locked")}</p>}
    <label htmlFor="web-page-on" className="flex min-h-11 items-center justify-between gap-3 text-sm"><span>{t("web.on")}</span>
      <Switch id="web-page-on" checked={on} disabled={!hydrated || busy || !publicProfile || !address.handle}
        onCheckedChange={(next) => next ? setAsking(true) : void send("/api/account/public-address/web-page", { on: false })} /></label>
    {on && address.handle && <Button type="button" variant="secondary" className="min-h-11 w-full" onClick={() => void copy()}>{copied ? t("web.copied") : t("web.copy")}</Button>}
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    <AlertDialog open={asking} onOpenChange={setAsking}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{t("web.confirmTitle")}</AlertDialogTitle><AlertDialogDescription>{t("web.confirmBody")}</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel className="min-h-11">{t("cancel")}</AlertDialogCancel>
        <AlertDialogAction className="min-h-11" onClick={() => void send("/api/account/public-address/web-page", { on: true, confirm: true })}>{t("web.confirm")}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </CardContent></Card>;
}
