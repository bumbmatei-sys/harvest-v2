"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormSection } from "@/components/form-section";
import { useRequest } from "@/hooks/use-request";
import type { ChurchListing } from "@/server/church-directory";

const methods = ["website", "contact", "manual"] as const;

/** Ministry page of a church: its directory listing. Admins see where it stands; only an owner changes it. Claim it, see where the check stands, confirm the details each year or remove it. */
export function ChurchListingCard({ tenantId, initial, owner }: { tenantId: string; initial: ChurchListing; owner: boolean }) {
  const t = useTranslations("ChurchListing"), format = useFormatter(), request = useRequest();
  const endpoint = `/api/workspaces/${tenantId}/church-directory`;
  const [listing, setListing] = useState(initial);
  const [method, setMethod] = useState<(typeof methods)[number]>(initial.method ?? "website");
  const [evidence, setEvidence] = useState(initial.evidence ?? "");
  const [publicVenues, setPublicVenues] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const { state } = listing;
  const claiming = state === "off" || state === "rejected";

  async function send(verb: "PUT" | "POST", body?: unknown) {
    setBusy(true); setError("");
    const result = await request<unknown>(endpoint, { method: verb, ...(body ? { body } : {}) });
    const fresh = result.ok ? await request<ChurchListing>(endpoint, { method: "GET" }) : result;
    setBusy(false);
    if (fresh.ok) setListing(fresh.data as ChurchListing); else setError(fresh.error);
  }
  const date = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium" });

  return <Card className="py-5 lg:py-6" data-church-listing={state}><CardContent className="px-4 lg:px-6">
    <FormSection title={t("title")} actions={state === "off" ? undefined : <Badge variant={state === "listed" ? "default" : "outline"}>{t(`states.${state}`)}</Badge>}>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      {listing.reason && (state === "rejected" || state === "suspended") && <p className="text-sm break-words" data-church-listing-reason="">{listing.reason}</p>}
      {state === "due" && listing.hiddenAt && <Alert role="status" data-church-listing-due=""><AlertDescription suppressHydrationWarning>{t("due", { date: date(listing.hiddenAt) })}</AlertDescription></Alert>}
      {state === "listed" && listing.expiresAt && <p className="text-sm text-muted-foreground" suppressHydrationWarning>{t("until", { date: date(listing.expiresAt) })}</p>}
      {owner && claiming && <>
        <Field><FieldLabel htmlFor="church-method">{t("method")}</FieldLabel>
          <Select value={method} onValueChange={(value) => { setMethod(value as typeof method); setEvidence(""); }}>
            <SelectTrigger id="church-method" className="min-h-11 w-full lg:min-h-9"><SelectValue /></SelectTrigger>
            <SelectContent>{methods.map((value) => <SelectItem key={value} value={value} className="min-h-11 lg:min-h-8">{t(`methods.${value}`)}</SelectItem>)}</SelectContent>
          </Select></Field>
        {method !== "manual" && <Field><FieldLabel htmlFor="church-evidence">{t(`evidence.${method}`)}</FieldLabel>
          <Input id="church-evidence" className="min-h-11 lg:min-h-9" maxLength={200} value={evidence} onChange={(event) => setEvidence(event.target.value)} /></Field>}
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <Checkbox className="relative max-lg:after:absolute max-lg:after:-inset-[14px]" checked={publicVenues} onCheckedChange={(value) => setPublicVenues(value === true)} />{t("publicVenues")}</label>
        <Button type="button" size="responsive" className="min-h-11 lg:min-h-9" disabled={busy || !publicVenues || (method !== "manual" && !evidence.trim())}
          onClick={() => void send("PUT", { optedIn: true, method, evidence: method === "manual" ? "" : evidence.trim(), publicVenues: true })}>{t("send")}</Button>
      </>}
      {owner && (state === "listed" || state === "due" || state === "expired" || state === "pending") && <div className="flex flex-wrap gap-2">
        {state !== "pending" && <Button type="button" size="responsive" className="min-h-11 lg:min-h-9" variant={state === "listed" ? "outline" : "default"} disabled={busy} onClick={() => void send("POST")}>{t("confirm")}</Button>}
        <Button type="button" size="responsive" className="min-h-11 lg:min-h-9" variant="ghost" disabled={busy} onClick={() => void send("PUT", { optedIn: false })}>{t(state === "pending" ? "withdraw" : "remove")}</Button>
      </div>}
    </FormSection>
  </CardContent></Card>;
}
