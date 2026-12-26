/** Derived from Shadcn UI Kit item date-picker-example1 (premium), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { CalendarCheck, CalendarClock, CalendarDays, Check, ChevronDown, ChevronRight, FilePen, Send, Settings2, Plus } from "lucide-react";
import { PhoneSheetCheck, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { useTranslations } from "next-intl";
import { DateField } from "@/components/date-field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Sheet } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import type { Schedule, Target } from "@/lib/social/api";
import { browserTimeZone, instantFrom, localValue, timeZones } from "@/lib/social/time";

const pad = (value: number) => String(value).padStart(2, "0");
const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/**
 * "Schedule post" (prototype open-schedule, Eden 16; a centred window on a computer): the posting schedule menu, two radio rows (the schedule's next free slot, or a day on the kit's
 * bordered calendar with a time and time zone), the zone when it is not this device's, Save as draft and Publish now (through the existing review step), and Confirm.
 */
export function PhoneScheduleSheet({ open, onOpenChange, schedules, scheduleId, onScheduleId, onManage, onNew, onDay, picked, onPick, blocked, onConfirm, onSaveDraft, onPublishNow }: {
  open: boolean; onOpenChange: (open: boolean) => void; schedules: readonly Schedule[]; scheduleId: string; onScheduleId: (id: string) => void; onManage: () => void; onNew: () => void; onDay?: string | null;
  /** A time kept with the draft: shown chosen, used only when Schedule is pressed. */ picked?: { scheduledFor: string } | null;
  /** A date and time chosen here is kept with the draft, confirmed or not; null when "next slot" is chosen instead. */
  onPick?: (target: { scheduledFor: string; timezone: string } | null) => void;
  blocked: boolean; onConfirm: (target: Target) => Promise<void>; onSaveDraft: () => void; onPublishNow: () => void;
}) {
  const t = useTranslations("SocialPublish.phone"), s = useTranslations("SocialPublish.schedule");
  const [mode, setMode] = React.useState<"next" | "time">(onDay || picked ? "time" : "next");
  const [start] = React.useState(() => picked ? localValue(picked.scheduledFor, browserTimeZone()).split("T") : null);
  const [zone, setZone] = React.useState(browserTimeZone), zones = React.useMemo(() => timeZones(browserTimeZone()), []);
  const [date, setDate] = React.useState(start?.[0] ?? onDay ?? ""), [time, setTime] = React.useState(start ? start[1].slice(0, 5) : onDay ? "09:00" : "");
  function record(next: { date: string; time: string; zone: string }) {
    const instant = next.date && next.time ? instantFrom(`${next.date}T${next.time}`, next.zone) : null;
    if (instant) onPick?.({ scheduledFor: instant, timezone: next.zone });
  }
  const [busy, setBusy] = React.useState(false), [error, setError] = React.useState("");
  const [today] = React.useState(() => dayKey(new Date()));
  // One schedule is simply "the schedule": "Any schedule" is only offered when there is a choice.
  const current = schedules.find((item) => item.id === scheduleId) ?? (schedules.length === 1 ? schedules[0] : undefined);
  const options = schedules.length > 1 ? [{ id: "", name: t("anySchedule") }, ...schedules] : schedules;
  const shownZone = mode === "time" ? zone : current?.timezone ?? zone;
  const row = "flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 aria-checked:bg-muted";

  async function confirm() {
    setError("");
    let target: Target;
    if (mode === "time") {
      const instant = date && time ? instantFrom(`${date}T${time}`, zone) : null;
      if (!instant) { setError(s("chooseTime")); return; }
      if (new Date(instant).getTime() <= Date.now()) { setError(s("inThePast")); return; }
      target = { kind: "time", scheduledFor: instant, timezone: zone };
    } else target = { kind: "next", ...(scheduleId ? { scheduleId } : {}) };
    setBusy(true);
    try { await onConfirm(target); onOpenChange(false); }
    catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : s("failed")); }
    finally { setBusy(false); }
  }

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
      <PhoneSheetContent title={t("scheduleSheet")} closeLabel={t("close")} className="overflow-y-auto" data-testid="phone-schedule-sheet">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-muted-foreground">{t("postingSchedule")}</span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="responsive" className="rounded-xl" data-testid="phone-schedule-menu">{current?.name ?? (schedules.length ? t("anySchedule") : s("newSchedule"))}<ChevronDown aria-hidden="true" className="-me-1 opacity-60" size={16} /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-56">
                {options.map((item) => <DropdownMenuItem key={item.id || "any"} className="min-h-11 justify-between" onSelect={() => onScheduleId(item.id)}>
                  {item.name}{item.id === (current?.id ?? "") && <Check aria-hidden="true" className="opacity-60" size={16} />}</DropdownMenuItem>)}
                {options.length > 0 && <DropdownMenuSeparator />}
                <DropdownMenuItem className="min-h-11" onSelect={onNew}><Plus aria-hidden="true" className="opacity-60" size={16} />{s("newSchedule")}</DropdownMenuItem>
                <DropdownMenuItem className="min-h-11" onSelect={onManage}><Settings2 aria-hidden="true" className="opacity-60" size={16} />{t("manageSchedules")}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div role="radiogroup" aria-label={s("how")} className="space-y-1">
            <button type="button" role="radio" aria-checked={mode === "next"} className={row} onClick={() => { setMode("next"); onPick?.(null); }}>
              <CalendarClock aria-hidden="true" className="size-5 shrink-0" />
              <span className="min-w-0 flex-1"><span className="block text-base">{t("nextSlot")}</span>
                <span className="block truncate text-sm text-muted-foreground">{current ? t("nextSlotIn", { schedule: current.name }) : t("nextSlotAny")}</span></span>
              <PhoneSheetCheck show={mode === "next"} />
            </button>
            <button type="button" role="radio" aria-checked={mode === "time"} className={row} onClick={() => setMode("time")}>
              <CalendarDays aria-hidden="true" className="size-5 shrink-0" />
              <span className="min-w-0 flex-1"><span className="block text-base">{t("chooseTime")}</span>
                <span className="block truncate text-sm text-muted-foreground">{t("chooseTimeNote")}</span></span>
              <PhoneSheetCheck show={mode === "time"} />
            </button>
          </div>
          {mode === "time" && <fieldset className="space-y-3" data-testid="phone-schedule-time">
            <legend className="sr-only">{t("chooseTime")}</legend>
            <DateField className="bg-transparent dark:bg-input/30" label={t("date")} required min={today} value={date} onChange={(value) => { setDate(value); record({ date: value, time, zone }); }} />
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label htmlFor="phone-schedule-time">{t("time")}</Label>
                <Input id="phone-schedule-time" type="time" className="min-h-11" value={time} onChange={(event) => { setTime(event.target.value); record({ date, time: event.target.value, zone }); }} /></div>
              <div className="space-y-1"><Label htmlFor="phone-schedule-zone">{s("timeZone")}</Label>
                <NativeSelect id="phone-schedule-zone" value={zone} onChange={(event) => { setZone(event.target.value); record({ date, time, zone: event.target.value }); }} className="min-h-11 w-full">
                  {zones.map((value) => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}</NativeSelect></div>
            </div>
          </fieldset>}
          {shownZone !== browserTimeZone() && <p className="text-sm text-muted-foreground" data-testid="phone-zone-line">{t("zoneLine", { zone: shownZone.split("/").pop()!.replaceAll("_", " ") })}</p>}
          <div className="border-t pt-1">
            <button type="button" className={row} onClick={() => { onOpenChange(false); onSaveDraft(); }}>
              <FilePen aria-hidden="true" className="size-5 shrink-0" /><span className="flex-1 text-base">{t("saveDraft")}</span><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
            </button>
            <button type="button" className={row} aria-disabled={blocked || undefined} onClick={() => { if (blocked) return; onOpenChange(false); onPublishNow(); }}>
              <Send aria-hidden="true" className="size-5 shrink-0" /><span className="flex-1 text-base">{t("publishNow")}</span><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
            </button>
          </div>
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        </div>
        <div className="sticky bottom-[calc(-24px-env(safe-area-inset-bottom))] -mx-4 bg-[var(--hv-sheet)] px-4 pt-3 pb-1">
          <Button type="button" size="lg" className="h-12 w-full rounded-full" aria-disabled={busy || blocked || undefined} onClick={() => { if (!busy && !blocked) void confirm(); }}>
            {busy ? <Spinner /> : <CalendarCheck aria-hidden="true" />}{t("confirm")}
          </Button>
        </div>
      </PhoneSheetContent>
    </Sheet>
  );
}
