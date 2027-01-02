/** Harvest composition on the Settings reference's form group, card fields and switch rows (FieldCard, CardField, st-item, shadcn Switch); no kit code. */
"use client";
import { useEffect, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CardField, FieldCard } from "@/components/settings/field-card";
import { useUnsavedGuard } from "@/components/settings/settings-unsaved";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useHydrated } from "@/hooks/use-hydrated";
import { useRequest } from "@/hooks/use-request";
import { languageName } from "@/lib/discover-ui";
import { countryCodes } from "@/lib/minister-profile";
import { regionName } from "@/lib/region-name";
import type { ChurchListing } from "@/server/church-directory";

const methods = ["website", "contact", "manual"] as const;
const shownFields = ["description", "website", "email", "phone", "socialLinks", "languages"] as const;
type Listing = ChurchListing & { help?: string | null };
type Choice = { city: string; region: string; country: string; places: string[] };
const choiceOf = (listing: Listing): Choice => ({ city: listing.area?.city ?? "", region: listing.area?.region ?? "", country: listing.area?.country ?? "",
  places: (listing.places ?? []).filter((place) => place.shown).map((place) => place.id) });

/** Whether something differs from what is kept. */
function differs(listing: Listing, choice: Choice, method: (typeof methods)[number], evidence: string) {
  const kept = choiceOf(listing);
  return choice.city.trim() !== kept.city || choice.region.trim() !== kept.region || choice.country !== kept.country
    || [...choice.places].sort().join() !== [...kept.places].sort().join() || method !== (listing.method ?? "website") || (method !== "manual" && evidence.trim() !== (listing.evidence ?? ""));
}

/**
 * The Directory listing of a ministry that is not a church: how Harvest checks it, what it says about where it is (all optional), each public place
 * confirmed one by one, and what becomes public. Only the owner changes it; nothing is filled in for them.
 */
export function MinistryListingScreen({ ministry, onOpen }: { ministry: { tenantId: string; name: string; role: string }; onOpen: (key: string) => void }) {
  const t = useTranslations("MinistryListing"), words = useTranslations("ChurchListing"), format = useFormatter(), locale = useLocale(), hydrated = useHydrated(), request = useRequest();
  const endpoint = `/api/workspaces/${ministry.tenantId}/church-directory`, owner = ministry.role === "owner";
  const [listing, setListing] = useState<Listing | null>(null), [failed, setFailed] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [removing, setRemoving] = useState(false);
  const [method, setMethod] = useState<(typeof methods)[number]>("website"), [evidence, setEvidence] = useState("");
  const [choice, setChoice] = useState<Choice>({ city: "", region: "", country: "", places: [] });

  // Read when the screen opens, and again after every change.
  const [stamp, setStamp] = useState(0);
  useEffect(() => {
    let live = true;
    void request<Listing>(endpoint, { method: "GET" }).then((result) => {
      if (!live) return;
      setFailed(!result.ok);
      if (!result.ok) return;
      const next = result.data;
      setListing(next); setChoice(choiceOf(next)); setMethod(next.method ?? "website"); setEvidence(next.evidence ?? "");
    });
    return () => { live = false; };
  }, [endpoint, request, stamp]);
  async function send(verb: "PUT" | "POST", body?: unknown) {
    setBusy(true); setError("");
    const result = await request<unknown>(endpoint, { method: verb, ...(body ? { body } : {}) });
    if (result.ok) setStamp((count) => count + 1); else setError(result.error);
    setBusy(false);
  }

  // Only what saving would send can be lost: leaving the screen then asks, and so does a reload.
  const unsaved = !!listing && owner && listing.state !== "suspended" && differs(listing, choice, method, evidence);
  useUnsavedGuard(unsaved);
  useEffect(() => {
    if (!unsaved) return;
    const ask = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [unsaved]);

  if (failed) return <Alert variant="destructive" role="alert" className="max-w-xl"><AlertDescription>{t("loadFailed")} <Button type="button" variant="link" onClick={() => setStamp((count) => count + 1)}>{t("retry")}</Button></AlertDescription></Alert>;
  if (!listing) return <div className="max-w-xl space-y-4" aria-busy="true"><Skeleton className="h-16 w-full" /><Skeleton className="h-40 w-full" /></div>;
  const { state } = listing, fresh = state === "off" || state === "rejected", current = state === "listed" || state === "due";
  const editable = owner && state !== "suspended";
  const places = listing.places ?? [], countries = (hydrated ? countryCodes : []).map((code) => [code, regionName(code, locale)] as const).sort((a, b) => a[1].localeCompare(b[1], locale));
  const chosen = places.filter((place) => choice.places.includes(place.id));
  const added = current && chosen.some((place) => !place.shown);
  const area = [choice.city.trim(), choice.region.trim(), choice.country && regionName(choice.country, locale)].filter(Boolean).join(", ");
  const parts = shownFields.filter((field) => listing.public?.fields[field] !== undefined);
  const line = "px-[15px] py-3 text-sm";
  /** What this place's switch means now: off, chosen and not yet sent, waiting for the check, or out in the Directory. */
  const placeLine = (place: (typeof places)[number]) => !choice.places.includes(place.id) ? t(place.shown && !place.waiting && current ? "placeHides" : "placeNotShown")
    : !place.shown ? t("placeWill") : place.waiting ? t("waiting") : current ? t("placeShown") : t("placeWill");
  /** The value as it will be given out. */
  const said = (field: typeof shownFields[number]) => {
    const value = listing.public?.fields[field];
    if (field === "languages") return (value as string[]).map((code) => languageName(code, locale)).join(", ");
    if (field === "socialLinks") return (value as { url: string }[]).map((link) => link.url).join(", ");
    return String(value);
  };
  // Saving is offered only when something differs from what is kept.
  const changed = differs(listing, choice, method, evidence);
  const claim = () => ({ optedIn: true, method, evidence: method === "manual" ? "" : evidence.trim(), publicVenues: false, places: chosen.map((place) => place.id),
    area: { city: choice.city.trim(), region: choice.region.trim(), country: choice.country } });
  const date = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium" });

  return <div className="st-flush mx-auto flex w-full max-w-xl flex-col gap-3" data-settings-screen="ministry/listing" data-church-listing={state}>
    <FieldCard title={t("status")}>
      <p className={`${line} font-medium`}>{words(`states.${state}`)}</p>
      {error && <p role="alert" className={`${line} text-destructive`}>{error}</p>}
      {listing.reason && (state === "rejected" || state === "suspended") && <p className={`${line} break-words`}>{listing.reason}</p>}
      {state === "suspended" && listing.help && <p className={line}><a className="inline-flex min-h-11 items-center break-all underline underline-offset-4" href={`mailto:${listing.help}`}>{words("questions", { email: listing.help })}</a></p>}
      {listing.changePending && current && <p className={line} role="status">{words("changePending")}</p>}
      {!listing.published && <p className={line} role="status">{words("publishFirst")}</p>}
      {state === "listed" && listing.expiresAt && <p className={`${line} text-muted-foreground`} suppressHydrationWarning>{words("until", { date: date(listing.expiresAt) })}</p>}
      {state === "due" && listing.hiddenAt && <p className={line} role="status" suppressHydrationWarning>{words("due", { date: date(listing.hiddenAt) })}</p>}
    </FieldCard>
    {editable && <>
      <FieldCard title={t("where")}>
        <CardField label={t("city")}>{(id) => <Input id={id} value={choice.city} maxLength={80} autoComplete="off" onChange={(event) => setChoice({ ...choice, city: event.target.value })} />}</CardField>
        <CardField label={t("region")}>{(id) => <Input id={id} value={choice.region} maxLength={80} autoComplete="off" onChange={(event) => setChoice({ ...choice, region: event.target.value })} />}</CardField>
        <CardField label={t("country")}>{(id) => <NativeSelect id={id} value={choice.country} autoComplete="off" onChange={(event) => setChoice({ ...choice, country: event.target.value })}>
          <NativeSelectOption value="">{t("notShown")}</NativeSelectOption>{countries.map(([code, name]) => <NativeSelectOption key={code} value={code}>{name}</NativeSelectOption>)}
        </NativeSelect>}</CardField>
      </FieldCard>
      <FieldCard title={t("places")}>
        {places.map((place) => <label key={place.id} className="st-item st-switch-row" data-listing-place="">
          <span className="st-grow"><span className="st-title">{[place.name, place.city].filter(Boolean).join(", ")}</span>
            <span className="st-detail">{placeLine(place)}</span></span>
          <Switch checked={choice.places.includes(place.id)} aria-label={t("showNamed", { place: place.name || place.city })} className="after:absolute after:inset-0 after:content-['']"
            onCheckedChange={(on) => setChoice({ ...choice, places: on ? [...choice.places, place.id] : choice.places.filter((id) => id !== place.id) })} />
        </label>)}
        {places.length === 0 && <button type="button" className="st-item" onClick={() => onOpen("ministry/locations")}><span className="st-grow"><span className="st-title">{t("addPlace")}</span></span></button>}
        {added && <p className={line} role="status" data-listing-new-place="">{t("newPlace")}</p>}
      </FieldCard>
      <FieldCard title={t("check")}>
        <CardField label={t("method")}>{(id) => <NativeSelect id={id} value={method} onChange={(event) => { setMethod(event.target.value as typeof method); setEvidence(""); }}>
          {methods.map((value) => <NativeSelectOption key={value} value={value}>{words(`methods.${value}`)}</NativeSelectOption>)}</NativeSelect>}</CardField>
        {method !== "manual" && <CardField label={words(`evidence.${method}`)}>{(id) => <Input id={id} maxLength={200} value={evidence} onChange={(event) => setEvidence(event.target.value)} />}</CardField>}
      </FieldCard>
    </>}
    {listing.public && <FieldCard title={t("becomesPublic")}>
      <ul className={`${line} space-y-2 break-words`} data-listing-preview="">
        {[[t("name"), listing.public.name], ...parts.map((field) => [t(`fields.${field}`), said(field)]), [t("area"), area || t("noArea")],
          ...(chosen.length ? chosen.map((place) => [t("place"), [place.name, place.city].filter(Boolean).join(", ")]) : [[t("place"), t("noPlace")]])]
          .map(([label, value], index) => <li key={index}><span className="block text-xs text-muted-foreground">{label}</span>{value}</li>)}
      </ul>
    </FieldCard>}
    {editable && (fresh || changed) && <div className="st-stack">
      <Button type="button" className="min-h-12 w-full rounded-xl text-sm font-semibold" disabled={busy || !listing.published || (method !== "manual" && !evidence.trim())} onClick={() => void send("PUT", claim())}>{fresh ? words("send") : t("save")}</Button>
    </div>}
    {owner && (current || state === "expired" || state === "pending") && <div className="st-stack">
      {(state === "due" || state === "expired") && <button type="button" className="st-button" disabled={busy} onClick={() => void send("POST")}>{words("confirm")}</button>}
      <button type="button" className="st-textbtn st-danger" disabled={busy} onClick={() => setRemoving(true)}>{words(state === "pending" ? "withdraw" : "remove")}</button>
    </div>}
    <ConfirmDialog tone="destructive" open={removing} onOpenChange={setRemoving} title={t(state === "pending" ? "withdrawTitle" : "removeTitle")} description={t("removeBody")} cancelLabel={t("cancel")}
      confirmLabel={words(state === "pending" ? "withdraw" : "remove")} onConfirm={() => { setRemoving(false); void send("PUT", { optedIn: false }); }} />
  </div>;
}
