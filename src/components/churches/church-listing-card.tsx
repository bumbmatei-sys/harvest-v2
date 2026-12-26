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
import { CardField, FieldCard } from "@/components/settings/field-card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useRequest } from "@/hooks/use-request";
import type { ChurchListing } from "@/server/church-directory";
import { cn } from "@/lib/utils";

const methods = ["website", "contact", "manual"] as const;

/** Ministry page of a church: its directory listing. Admins see where it stands; only an owner changes it. Claim it, see where the check stands, confirm the details each year or remove it. */
export function ChurchListingCard({ tenantId, initial, owner, help, settings = false }: { tenantId: string; initial: ChurchListing; owner: boolean; /** Drawn as the Settings screen draws its grouped cards. */ settings?: boolean; /** Where to write when Harvest removed the listing. */ help?: string | null }) {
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

  if (settings) {
    const line = "px-[15px] py-3 text-sm";
    return <div className="flex flex-col gap-3" data-church-listing={state}>
      <FieldCard title={t("title")}>
        {state !== "off" && <p className={cn(line, "font-medium")}>{t(`states.${state}`)}</p>}
        {error && <p role="alert" className={cn(line, "text-destructive")}>{error}</p>}
        {listing.reason && (state === "rejected" || state === "suspended") && <p className={cn(line, "break-words")} data-church-listing-reason="">{listing.reason}</p>}
        {state === "suspended" && help && <p className={line}><a className="inline-flex min-h-11 items-center break-all underline underline-offset-4" href={`mailto:${help}`}>{t("questions", { email: help })}</a></p>}
        {listing.changePending && (state === "listed" || state === "due") && <p className={line} role="status" data-church-listing-change="">{t("changePending")}</p>}
        {!listing.published && (state === "pending" || state === "listed" || state === "due" || (owner && claiming)) && <p role="status" className={line} data-church-listing-unpublished="">{t("publishFirst")}</p>}
        {state === "due" && listing.hiddenAt && <p role="status" className={line} data-church-listing-due="" suppressHydrationWarning>{t("due", { date: date(listing.hiddenAt) })}</p>}
        {state === "listed" && listing.expiresAt && <p className={cn(line, "text-muted-foreground")} suppressHydrationWarning>{t("until", { date: date(listing.expiresAt) })}</p>}
        {owner && claiming && <>
          <CardField label={t("method")}>{(id) => <NativeSelect id={id} value={method} onChange={(event) => { setMethod(event.target.value as typeof method); setEvidence(""); }}>
            {methods.map((value) => <NativeSelectOption key={value} value={value}>{t(`methods.${value}`)}</NativeSelectOption>)}</NativeSelect>}</CardField>
          {method !== "manual" && <CardField label={t(`evidence.${method}`)}>{(id) => <Input id={id} maxLength={200} value={evidence} onChange={(event) => setEvidence(event.target.value)} />}</CardField>}
          <label className={cn(line, "flex min-h-11 items-center gap-3")}>
            <Checkbox className="relative max-lg:after:absolute max-lg:after:-inset-[14px]" checked={publicVenues} onCheckedChange={(value) => setPublicVenues(value === true)} />{t("publicVenues")}</label>
        </>}
      </FieldCard>
      {owner && claiming && <div className="st-stack"><button type="button" className="st-button" disabled={busy || !listing.published || !publicVenues || (method !== "manual" && !evidence.trim())}
        onClick={() => void send("PUT", { optedIn: true, method, evidence: method === "manual" ? "" : evidence.trim(), publicVenues: true })}>{t("send")}</button></div>}
      {owner && (state === "listed" || state === "due" || state === "expired" || state === "pending") && <div className="st-stack">
        {state !== "pending" && <button type="button" className="st-button" disabled={busy} onClick={() => void send("POST")}>{t("confirm")}</button>}
        <button type="button" className="st-button" disabled={busy} onClick={() => void send("PUT", { optedIn: false })}>{t(state === "pending" ? "withdraw" : "remove")}</button>
      </div>}
    </div>;
  }

  return <Card className="py-5 lg:py-6" data-church-listing={state} data-density="comfortable"><CardContent className="px-4 lg:px-6">
    <FormSection title={t("title")} actions={state === "off" && owner ? undefined : <Badge variant={state === "listed" ? "default" : "outline"}>{t(`states.${state}`)}</Badge>}>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      {listing.reason && (state === "rejected" || state === "suspended") && <p className="text-sm break-words" data-church-listing-reason="">{listing.reason}</p>}
      {state === "suspended" && help && <p className="text-sm text-muted-foreground"><a className="inline-flex min-h-11 items-center break-all underline underline-offset-4" href={`mailto:${help}`}>{t("questions", { email: help })}</a></p>}
      {listing.changePending && (state === "listed" || state === "due") && <p className="text-sm" role="status" data-church-listing-change="">{t("changePending")}</p>}
      {!listing.published && (state === "pending" || state === "listed" || state === "due" || (owner && claiming)) && <Alert role="status" data-church-listing-unpublished=""><AlertDescription>{t("publishFirst")}</AlertDescription></Alert>}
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
        <Button type="button" size="responsive" className="min-h-11 lg:min-h-9" disabled={busy || !listing.published || !publicVenues || (method !== "manual" && !evidence.trim())}
          onClick={() => void send("PUT", { optedIn: true, method, evidence: method === "manual" ? "" : evidence.trim(), publicVenues: true })}>{t("send")}</Button>
      </>}
      {owner && (state === "listed" || state === "due" || state === "expired" || state === "pending") && <div className="flex flex-wrap gap-2">
        {state !== "pending" && <Button type="button" size="responsive" className="min-h-11 lg:min-h-9" variant={state === "listed" ? "outline" : "default"} disabled={busy} onClick={() => void send("POST")}>{t("confirm")}</Button>}
        <Button type="button" size="responsive" className={cn("min-h-11 lg:min-h-9", state === "pending" && "-ml-2.5")} variant="ghost" disabled={busy} onClick={() => void send("PUT", { optedIn: false })}>{t(state === "pending" ? "withdraw" : "remove")}</Button>
      </div>}
    </FormSection>
  </CardContent></Card>;
}
