"use client";
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/date-field";
import { PhoneSheetCheck, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Sheet } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import type { Schedule, Target } from "@/lib/social/api";
import { browserTimeZone, instantFrom, localValue, timeZones } from "@/lib/social/time";

/**
 * Picks when a post goes out: an exact date and time in a chosen time zone, or the next free slot of a posting schedule (when `allowNext`).
 * The date and time field is the keyboard and touch alternative to dragging in the planner. `confirmLabel` names the consequence.
 */
export function ScheduleDialog({ open, onOpenChange, title, confirmLabel, schedules, scheduleId, initialIso, initialZone, allowNext = true, onNew, onConfirm }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; confirmLabel: string; schedules: readonly Schedule[]; scheduleId?: string;
  initialIso?: string; initialZone?: string; allowNext?: boolean; /** Opens the new schedule form; the schedule it creates is selected here. */ onNew?: () => void; onConfirm: (target: Target) => Promise<void>;
}) {
  const t = useTranslations("SocialPublish.schedule"), phone = useTranslations("SocialPublish.phone");
  const zone0 = initialZone ?? browserTimeZone();
  const [mode, setMode] = useState<"time" | "next">("time"), [zone, setZone] = useState(zone0);
  const [local, setLocal] = useState(() => initialIso ? localValue(initialIso, zone0) : ""), [schedule, setSchedule] = useState(scheduleId ?? "");
  // The day and the time are chosen apart; together they are the local moment.
  const day = local.split("T")[0] ?? "", time = local.split("T")[1] ?? "";
  const [today] = useState(() => localValue(new Date().toISOString(), zone0).slice(0, 10));
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [known, setKnown] = useState(() => schedules.map((item) => item.id));
  const added = schedules.find((item) => !known.includes(item.id));
  if (added) { setKnown(schedules.map((item) => item.id)); setMode("next"); setSchedule(added.id); }
  const zones = useMemo(() => timeZones(zone0), [zone0]);
  const instant = mode === "time" ? instantFrom(local, zone) : null;
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError("");
    const past = instant !== null && new Date(instant).getTime() <= Date.now();
    if (mode === "time" && (!instant || past)) { setError(t(past ? "inThePast" : "chooseTime")); return; }
    setBusy(true);
    try { await onConfirm(mode === "time" ? { kind: "time", scheduledFor: instant!, timezone: zone } : { kind: "next", ...(schedule ? { scheduleId: schedule } : {}) }); onOpenChange(false); }
    catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : t("failed")); }
    finally { setBusy(false); }
  }
  const row = "flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 text-start text-[15px] outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-checked:bg-muted";
  return <Sheet open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
    <PhoneSheetContent title={title} closeLabel={phone("close")} className="overflow-y-auto" data-testid="schedule-dialog">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {allowNext && <div role="radiogroup" aria-label={t("how")} className="space-y-1">
          {(["time", "next"] as const).map((value) => <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)} className={row}>
            {t(value === "time" ? "setTime" : "nextSlot")}<PhoneSheetCheck show={mode === value} /></button>)}
        </div>}
        {mode === "time" ? <div className="space-y-3">
          <div className="grid grid-cols-[minmax(0,1fr)_8rem] items-end gap-3">
            <DateField className="bg-transparent dark:bg-input/30" label={t("date")} required min={today} value={day} onChange={(value) => setLocal(value ? `${value}T${time || "09:00"}` : "")} />
            <label className="block space-y-1 text-sm font-medium">{t("time")}<Input type="time" value={time} onChange={(event) => setLocal(`${day || today}T${event.target.value}`)} className="min-h-11 lg:min-h-9" /></label>
          </div>
          <label className="block space-y-1 text-sm font-medium">{t("timeZone")}<NativeSelect value={zone} onChange={(event) => { const next = event.target.value; if (local && instant) setLocal(localValue(instant, next)); setZone(next); }} className="min-h-11">
            {zones.map((value) => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}</NativeSelect></label>
        </div> : <div className="space-y-2"><label className="block space-y-1 text-sm font-medium">{t("schedule")}<NativeSelect value={schedule} onChange={(event) => setSchedule(event.target.value)} className="min-h-11">
          <NativeSelectOption value="">{t("automatic")}</NativeSelectOption>
          {schedules.map((item) => <NativeSelectOption key={item.id} value={item.id}>{item.name}</NativeSelectOption>)}</NativeSelect></label>
          {onNew && <Button type="button" variant="ghost" size="responsive" onClick={onNew}><Plus aria-hidden="true" />{t("newSchedule")}</Button>}</div>}
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        <Button type="submit" size="lg" className="h-12 w-full rounded-full" aria-disabled={busy || undefined}>{busy && <Spinner />}{confirmLabel}</Button>
      </form>
    </PhoneSheetContent>
  </Sheet>;
}
