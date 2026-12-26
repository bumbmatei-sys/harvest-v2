/** Harvest-owned: where a button or a row goes. With a published public page it is a choice (our page, an event, giving, a web address); without one it is the address. */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { useRequest } from "@/hooks/use-request";
import { httpsUrl } from "@/lib/email/blocks";

type Places = { page: string; events: { slug: string; title: string }[] };

/** The addresses that open for a reader today: nothing is offered that would answer "not found". */
function usePlaces(tenantId: string) {
  const request = useRequest(), [places, setPlaces] = useState<Places | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const base = `/api/workspaces/${tenantId}/link-in-bio`;
      // Looked at first without creating the page: the full read makes one when there is none.
      const peek = await request<{ handle: string | null }>(`${base}?peek=1`, { method: "GET" });
      if (!live || !peek.ok || !peek.data.handle) return;
      const own = await request<{ handle: string; status: string; publicOrigin: string }>(base, { method: "GET" });
      if (!live || !own.ok || own.data.status !== "published" || !own.data.publicOrigin.startsWith("https:")) return;
      const choices = await request<{ events?: Places["events"] }>(`${base}/choices`, { method: "GET" });
      if (live) setPlaces({ page: `${own.data.publicOrigin.replace(/\/$/, "")}/@${encodeURIComponent(own.data.handle)}`, events: choices.ok ? choices.data.events ?? [] : [] });
    })();
    return () => { live = false; };
  }, [request, tenantId]);
  return places;
}

export function GoesTo({ tenantId, id, value, onChange }: { tenantId: string; id: string; value: string; onChange: (value: string) => void }) {
  const t = useTranslations("NewsletterCampaigns.fields"), places = usePlaces(tenantId);
  const [typing, setTyping] = useState(false);
  const known = places ? [places.page, `${places.page}/give`, ...places.events.map((event) => `${places.page}/events/${event.slug}`)] : [];
  const custom = !places || typing || (value !== "" && !known.includes(value));
  const invalid = value !== "" && !httpsUrl(value);
  const address = <Input id={places ? `${id}-address` : id} className="min-h-11" inputMode="url" maxLength={2000} aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : undefined}
    value={value} onChange={(event) => onChange(event.target.value)} />;
  return <div className="space-y-2">
    <Label htmlFor={id}>{t("goesTo")}</Label>
    {places && <NativeSelect id={id} className="w-full" value={custom ? "web" : value} onChange={(event) => { const next = event.target.value; setTyping(next === "web"); onChange(next === "web" ? "" : next); }}>
      {value === "" && !typing && <NativeSelectOption value="">{t("chooseWhere")}</NativeSelectOption>}
      <NativeSelectOption value={places.page}>{t("ourPage")}</NativeSelectOption>
      <NativeSelectOption value={`${places.page}/give`}>{t("giving")}</NativeSelectOption>
      {places.events.length > 0 && <NativeSelectOptGroup label={t("anEvent")}>{places.events.map((event) => <NativeSelectOption key={event.slug} value={`${places.page}/events/${event.slug}`}>{event.title}</NativeSelectOption>)}</NativeSelectOptGroup>}
      <NativeSelectOption value="web">{t("webAddress")}</NativeSelectOption>
    </NativeSelect>}
    {custom && (places ? <><Label htmlFor={`${id}-address`}>{t("webAddress")}</Label>{address}</> : address)}
    {invalid && <p id={`${id}-error`} className="text-sm text-destructive">{t("invalidLink")}</p>}
  </div>;
}
