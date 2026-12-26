/** Harvest-owned composition of the phone drawer, the services' colour tiles and installed shadcn parts: one shared service as someone on its team sees it, with their answer docked at the bottom (U03-15). No new kit code. */
"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { FileText, ListMusic } from "lucide-react";
import { FileViewer } from "@/components/files/file-viewer";
import { useClockLocale } from "@/components/crm/ministry-time-zone";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneSheet, PhoneSheetContent, PhoneSheetTrigger } from "@/components/phone-nav/phone-sheet";
import { partLook } from "@/components/services/part-look";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useRequest } from "@/hooks/use-request";
import { formatClock } from "@/lib/clock";
import { partTimes } from "@/lib/service-order";
import { cn } from "@/lib/utils";
import type { VolunteerService } from "@/server/serving";

export function ServiceOrder({ ministryId, serviceId, onAnswered }: { ministryId: string; serviceId: string; onAnswered?: () => void }) {
  const t = useTranslations("ServingInvites"), common = useTranslations("ComponentsAppShell"), format = useFormatter(), locale = useClockLocale(), request = useRequest();
  const [open, setOpen] = useState(false), [data, setData] = useState<VolunteerService | null>(null), [error, setError] = useState("");
  const [changing, setChanging] = useState(false), [busy, setBusy] = useState(false);
  async function load() {
    const result = await request<VolunteerService>(`/api/account/serving/services/${serviceId}?ministry=${ministryId}`, { method: "GET" });
    if (result.ok) setData(result.data); else { setData(null); setError(result.error); }
  }
  function show(next: boolean) {
    setOpen(next);
    if (!next) return;
    setError(""); setChanging(false);
    void load();
  }
  // Sheet music or slides open in Harvest's reader; access is checked by the server each time.
  const [reading, setReading] = useState<VolunteerService["parts"][number]["file"]>(null);
  const read = async (position: number) => {
    const response = await fetch(`/api/account/serving/services/${serviceId}/files/${position}?ministry=${ministryId}`, { cache: "no-store" }).catch(() => null);
    return response?.ok ? response.blob() : null;
  };
  const shifts = data?.shifts ?? [];
  const declined = shifts.some((shift) => shift.declineRequested), coming = shifts.length > 0 && shifts.every((shift) => shift.confirmed);
  /** The same answer for each of the reader's shifts in this service. */
  async function answer(action: "confirm" | "decline" | "withdraw") {
    setBusy(true); setError("");
    for (const shift of shifts) {
      const result = await request("/api/account/serving/invitations", { method: "PUT", body: { action, ministryId, slotId: shift.slotId, ...(action === "confirm" ? { startsAt: shift.startsAt } : {}) } });
      if (!result.ok) { setError(result.error); break; }
    }
    await load();
    setBusy(false); setChanging(false); onAnswered?.();
  }
  /** "Change" takes a "can't" back; after "I'll be there" it shows both answers again. */
  const reconsider = () => { if (declined) void answer("withdraw"); else setChanging(true); };
  // Everything is read on the ministry's own clock.
  const clock = (at: Date) => formatClock(at, locale, data!.timeZone);
  const starts = data ? partTimes(data.startsAt, data.parts).starts : [];
  return <PhoneSheet open={open} onOpenChange={show}>
    <PhoneSheetTrigger asChild><Button type="button" variant="outline" size="sm" className="max-lg:min-h-11" data-serving-order=""><ListMusic aria-hidden="true" />{t("order")}</Button></PhoneSheetTrigger>
    <PhoneSheetContent fit title={data?.title ?? t("order")} closeLabel={common("phoneBack")} className="overflow-y-auto" data-serving-service="">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!data && !error && <div className="flex justify-center py-8"><Spinner className="size-6" /></div>}
      {data && <div className="flex flex-col gap-4">
        <p className="text-center text-sm text-muted-foreground">{[format.dateTime(new Date(data.startsAt), { weekday: "long", day: "numeric", month: "long", timeZone: data.timeZone }), clock(new Date(data.startsAt))].join(", ")}
          {data.arriveMinutes ? <span className="block font-medium text-foreground">{t("arriveAt", { time: clock(new Date(Date.parse(data.startsAt) - data.arriveMinutes * 60_000)) })}</span> : null}</p>
        {data.parts.length > 0 && <ol aria-label={t("order")} className="overflow-hidden rounded-2xl border bg-card">{data.parts.map((part, index) => <li key={index} className={cn("flex items-start gap-3 border-b px-3 py-2.5 last:border-b-0", part.mine && "bg-selected")} data-serving-part={part.mine ? "mine" : ""}>
          <span className="w-16 shrink-0 pt-2 text-sm font-semibold whitespace-nowrap tabular-nums text-muted-foreground">{clock(starts[index]!)}</span>
          <AppTile app={partLook[part.kind]} className="size-9" />
          <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium break-words">{part.title}</span>
            <span className="block text-xs text-muted-foreground">{[part.mine ? t("yourPart") : "", part.who, part.songKey ? t("inKey", { key: part.songKey }) : "", t("minutes", { count: part.minutes })].filter(Boolean).join(", ")}</span>
            {part.note && <span className="mt-1 block text-sm break-words whitespace-pre-wrap">{part.note}</span>}
            {part.file?.deleted && <span className="mt-2 flex items-center gap-2 text-sm text-muted-foreground" data-file-deleted=""><FileText aria-hidden="true" className="size-4 shrink-0" />{t("fileDeleted")}</span>}
            {part.file && !part.file.deleted && <Button type="button" variant="outline" size="sm" data-round="" className="mt-2 min-h-11 max-w-full rounded-full" aria-label={t("openFile", { name: part.file.name })} onClick={() => setReading(part.file)}>
              <FileText aria-hidden="true" /><span className="truncate">{part.file.name}</span></Button>}</span>
        </li>)}</ol>}
        {data.teams.length > 0 && <div className="flex flex-col gap-2"><h3 className="text-sm font-semibold">{t("whoServes")}</h3>
          <ul className="overflow-hidden rounded-2xl border bg-card">{data.teams.map((team) => <li key={team.team} className="border-b px-3 py-2.5 last:border-b-0" data-serving-service-team={team.team}>
            <span className="block text-sm font-semibold">{team.team}</span>
            <span className="block text-sm text-muted-foreground">{[...team.names, team.count > team.names.length ? t("others", { count: team.count - team.names.length }) : ""].filter(Boolean).join(", ")}</span>
          </li>)}</ul></div>}
        {shifts.some((shift) => shift.newDate || shift.timeChanged) && <p role="status" className="text-center text-sm font-semibold">{t(shifts.some((shift) => shift.newDate) ? "newDate" : "timeChanged")}</p>}
        {shifts.length > 0 && <div className="sticky bottom-0 -mx-1 flex gap-2 border-t border-[var(--hv-row-line)] bg-[var(--hv-sheet)] px-1 pt-3 pb-1" data-serving-answer="">
          {(declined || coming) && !changing
            ? <><p role="status" className="flex min-h-11 flex-1 items-center text-[15px] font-semibold">{t(declined ? "asked" : "coming")}</p>
              <Button type="button" variant="secondary" data-round="" className="min-h-11 rounded-full px-5" disabled={busy} onClick={reconsider}>{t("change")}</Button></>
            : <><Button type="button" data-round="" className="min-h-11 flex-1 rounded-full font-semibold" disabled={busy} onClick={() => void answer("confirm")}>{t("beThere")}</Button>
              <Button type="button" variant="secondary" data-round="" className="min-h-11 flex-1 rounded-full font-semibold" disabled={busy} onClick={() => void answer("decline")}>{t("cantMakeIt")}</Button></>}
        </div>}
      </div>}
      {reading && <FileViewer open onOpenChange={(next) => { if (!next) setReading(null); }} file={reading} load={() => read(reading.position)} />}
    </PhoneSheetContent>
  </PhoneSheet>;
}
