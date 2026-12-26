/** Harvest-owned composition of the shared phone drawer, installed fields and the shared date control: "Edit project" (drawing screens-1 `edit`). No new kit code. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { MapPin } from "lucide-react";
import { builderFields, builderMainButton } from "@/components/builder/builder-phone";
import { DatePicker } from "@/components/date-field";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { placeLine } from "@/lib/campaigns";
import { cn } from "@/lib/utils";

export type ProjectDetails = { name: string; description: string | null; place: string | null; startDate: string | null; endDate: string | null; timeZone: string | null };

const zones = () => { try { return Intl.supportedValuesOf("timeZone"); } catch { return []; } };
/** "America/New_York" reads "New York". */
const city = (zone: string) => zone.split("/").slice(1).join(", ").replaceAll("_", " ") || zone;
const field = "flex flex-col items-stretch gap-2";

export function EditProjectSheet({ tenantId, campaignId, details, ministryZone, open, onOpenChange, note }: {
  tenantId: string; campaignId: string; details: ProjectDetails; ministryZone: string; open: boolean; onOpenChange: (open: boolean) => void; /** Why the sheet was opened, shown above the fields. */ note?: string }) {
  return <PhoneSheet open={open} onOpenChange={onOpenChange}>
    {open && <Fields tenantId={tenantId} campaignId={campaignId} details={details} ministryZone={ministryZone} onDone={() => onOpenChange(false)} note={note} />}
  </PhoneSheet>;
}

function Fields({ tenantId, campaignId, details, ministryZone, onDone, note }: { tenantId: string; campaignId: string; details: ProjectDetails; ministryZone: string; onDone: () => void; note?: string }) {
  const t = useTranslations("CampaignProject"), common = useTranslations("ComponentsAppShell"), request = useRequest(), router = useRouter();
  const first = { name: details.name, description: details.description ?? "", place: details.place ?? "", startDate: details.startDate ?? "", endDate: details.endDate ?? "", timeZone: details.timeZone ?? ministryZone };
  const [draft, setDraft] = useState(first), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const set = (next: Partial<typeof first>) => setDraft((old) => ({ ...old, ...next }));
  // What the drawer started from; the server refuses to write over a change saved since.
  const [base, setBase] = useState(first), [changed, setChanged] = useState(false);
  const list = zones();
  const all = list.includes(draft.timeZone) ? list : [draft.timeZone, ...list];
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/campaigns/${campaignId}`, { method: "PATCH", body: { ...sent(draft), was: { ...sent(base), timeZone: details.timeZone === null && base.timeZone === ministryZone ? null : base.timeZone || null } } });
    setBusy(false);
    if (!result.ok) { if (result.details?.reason === "changed") setChanged(true); else setError(result.error); return; }
    onDone(); router.refresh();
  }
  const sent = (from: typeof first) => ({ name: from.name.trim(), description: from.description.trim() || null, place: from.place.trim() || null, startDate: from.startDate || null, endDate: from.endDate || null, timeZone: from.timeZone || null });
  /** Reads what is stored now: fields left alone take it, what was typed here stays. */
  async function reload() {
    const result = await request<{ name: string; description: string | null; cityRegion: string | null; country: string | null; startDate: string | null; endDate: string | null; timeZone: string | null }>(`/api/workspaces/${tenantId}/campaigns/${campaignId}`, { method: "GET" });
    if (!result.ok) { setError(result.error); return; }
    const now = result.data;
    const next = { name: now.name, description: now.description ?? "", place: placeLine(now.cityRegion, now.country) ?? "", startDate: now.startDate ?? "", endDate: now.endDate ?? "", timeZone: now.timeZone ?? ministryZone };
    setDraft((old) => Object.fromEntries((Object.keys(next) as (keyof typeof next)[]).map((key) => [key, old[key] !== base[key] ? old[key] : next[key]])) as typeof next);
    setBase(next); setChanged(false); router.refresh();
  }
  return <PhoneSheetContent fit onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }} title={t("editProject")} closeLabel={common("phoneBack")} className="max-h-[94dvh] overflow-y-auto" data-project-edit="" dirty={JSON.stringify(draft) !== JSON.stringify(base)}>
    <form className={cn("flex flex-col gap-4 pt-1", builderFields, "[&_input]:h-13! [&_select]:h-13!")} onSubmit={(event) => void save(event)}>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      {changed && <Alert role="alert"><AlertDescription className="flex flex-wrap items-center justify-between gap-2"><span>{t("changedElsewhere")}</span>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void reload()}>{t("reload")}</Button></AlertDescription></Alert>}
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <Label className={field}>{t("editName")}<Input value={draft.name} maxLength={200} required onChange={(event) => set({ name: event.target.value })} /></Label>
      <Label className={field}><span>{t("editAbout")} <span className="font-normal text-muted-foreground">{t("optional")}</span></span><Textarea rows={3} maxLength={5000} className="resize-none" value={draft.description} onChange={(event) => set({ description: event.target.value })} /></Label>
      <div className="grid grid-cols-2 gap-3">
        <Label className={field}>{t("editStarts")}<DatePicker value={draft.startDate} onChange={(startDate) => set({ startDate })} className="h-13 rounded-[14px] border-0 bg-[var(--hv-field)] lg:min-h-13" /></Label>
        <Label className={field}>{t("editEnds")}<DatePicker value={draft.endDate} min={draft.startDate || undefined} onChange={(endDate) => set({ endDate })} className="h-13 rounded-[14px] border-0 bg-[var(--hv-field)] lg:min-h-13" /></Label>
      </div>
      <Label className={field}>{t("editPlace")}<span className="relative block"><Input value={draft.place} maxLength={310} className="pe-11" onChange={(event) => set({ place: event.target.value })} />
        <MapPin aria-hidden="true" className="pointer-events-none absolute end-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /></span></Label>
      <Label className={cn(field, "[&>div]:w-full")}>{t("editZone")}<NativeSelect value={draft.timeZone} onChange={(event) => set({ timeZone: event.target.value })}>
        {all.map((zone) => <NativeSelectOption key={zone} value={zone}>{city(zone)}</NativeSelectOption>)}
      </NativeSelect></Label>
      <Button type="submit" className={cn(builderMainButton, "mt-1 bg-foreground text-background hover:bg-foreground/90")} disabled={busy || !draft.name.trim()}>{t("editSave")}</Button>
    </form>
  </PhoneSheetContent>;
}
