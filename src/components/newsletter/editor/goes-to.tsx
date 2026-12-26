/** Harvest-owned: where a button ("Goes to") or a row ("Tap opens") goes, as a list: our page, giving, an event, a row's place on a map, or a web address. */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { useRequest } from "@/hooks/use-request";
import { httpsUrl } from "@/lib/email/blocks";

export const mapSearch = "https://www.openstreetmap.org/search?query=";

export type PublicEvent = { slug: string; title: string; startsAt: string; timeZone: string; location: string | null };
type Places = { /** The ministry's published page on a secure address; null without one. */ page: string | null; events: PublicEvent[];
  /** Published forms, only while public forms may collect. */ forms: { slug: string; title: string }[] };

/** What of the ministry's opens for a reader today; "failed" when it could not be read. */
export async function readPlaces(request: ReturnType<typeof useRequest>, tenantId: string): Promise<Places | "failed"> {
  const base = `/api/workspaces/${tenantId}/link-in-bio`;
  // Looked at first without creating the page: the full read makes one when there is none.
  const peek = await request<{ handle: string | null }>(`${base}?peek=1`, { method: "GET" });
  if (!peek.ok) return "failed";
  const own = peek.data.handle ? await request<{ handle: string; status: string; publicOrigin: string }>(base, { method: "GET" }) : null;
  if (own && !own.ok) return "failed";
  const page = own?.ok && own.data.status === "published" && own.data.publicOrigin.startsWith("https:") ? `${own.data.publicOrigin.replace(/\/$/, "")}/@${encodeURIComponent(own.data.handle)}` : null;
  const choices = await request<{ events?: PublicEvent[]; forms?: Places["forms"]; formsCanPublish?: boolean }>(`${base}/choices`, { method: "GET" });
  if (!choices.ok) return page ? { page, events: [], forms: [] } : "failed";
  return { page, events: page ? choices.data.events ?? [] : [], forms: choices.data.formsCanPublish ? choices.data.forms ?? [] : [] };
}

/** The addresses that open for a reader today: nothing is offered that would answer "not found". */
export function usePlaces(tenantId: string) {
  const request = useRequest(), [places, setPlaces] = useState<Places | null>(null);
  useEffect(() => {
    let live = true;
    void readPlaces(request, tenantId).then((found) => { if (live && found !== "failed") setPlaces(found); });
    return () => { live = false; };
  }, [request, tenantId]);
  return places;
}

export const formAddress = (origin: string | undefined, slug: string) => origin?.startsWith("https:") ? `${origin}/f/${encodeURIComponent(slug)}` : "";

export function GoesTo({ tenantId, origin, id, label, value, onChange, place }: { tenantId: string; origin?: string; id: string; label: string; value: string; onChange: (value: string) => void;
  /** Where a row says something happens: it can open on a map. */ place?: string }) {
  const t = useTranslations("NewsletterCampaigns.fields"), places = usePlaces(tenantId);
  const [typing, setTyping] = useState(false);
  const map = place?.trim() ? mapSearch + encodeURIComponent(place.trim()) : "";
  const page = places?.page, forms = (places?.forms ?? []).map((form) => ({ ...form, url: formAddress(origin, form.slug) })).filter((form) => form.url);
  const known = [map, ...forms.map((form) => form.url), ...(page ? [page, `${page}/give`, ...places.events.map((event) => `${page}/events/${event.slug}`)] : [])].filter(Boolean);
  const custom = typing || (value !== "" && !known.includes(value));
  const invalid = value !== "" && !httpsUrl(value);
  return <div className="space-y-2">
    <Label htmlFor={id}>{label}</Label>
    <NativeSelect id={id} className="w-full" value={custom ? "web" : value} onChange={(event) => { const next = event.target.value; setTyping(next === "web"); onChange(next === "web" ? "" : next); }}>
      <NativeSelectOption value="">{t("nowhere")}</NativeSelectOption>
      {page && <><NativeSelectOption value={page}>{t("ourPage")}</NativeSelectOption>
        <NativeSelectOption value={`${page}/give`}>{t("giving")}</NativeSelectOption></>}
      {page && places.events.length > 0 && <NativeSelectOptGroup label={t("anEvent")}>{places.events.map((event) => <NativeSelectOption key={event.slug} value={`${page}/events/${event.slug}`}>{event.title}</NativeSelectOption>)}</NativeSelectOptGroup>}
      {forms.length > 0 && <NativeSelectOptGroup label={t("aForm")}>{forms.map((form) => <NativeSelectOption key={form.slug} value={form.url}>{form.title}</NativeSelectOption>)}</NativeSelectOptGroup>}
      {map && <NativeSelectOption value={map}>{t("map")}</NativeSelectOption>}
      <NativeSelectOption value="web">{t("webAddress")}</NativeSelectOption>
    </NativeSelect>
    {custom && <><Label htmlFor={`${id}-address`}>{t("webAddress")}</Label>
      <Input id={`${id}-address`} className="min-h-11" inputMode="url" maxLength={2000} aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : undefined} value={value} onChange={(event) => onChange(event.target.value)} /></>}
    {invalid && <p id={`${id}-error`} className="text-sm text-destructive">{t("invalidLink")}</p>}
  </div>;
}
