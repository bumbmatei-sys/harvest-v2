/** Derived from Shadcn UI Kit item date-picker-example1 (premium), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { CalendarCheck, CalendarClock, CalendarDays, Check, ChevronDown, ChevronRight, FilePen, Send, Settings2, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Calendar } from "@/components/ui/calendar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import type { Schedule, Target } from "@/lib/social/api";
import { browserTimeZone, instantFrom, timeZones } from "@/lib/social/time";
import { cn } from "@/lib/utils";

const pad = (value: number) => String(value).padStart(2, "0");
const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/**
 * "Schedule post" (prototype open-schedule, Eden 16): the posting schedule menu, two radio rows (the schedule's next free slot, or a day on the kit's
 * bordered calendar with a time and time zone), the zone and account count, Save as draft and Publish now (through the existing review step), and Confirm.
 */
export function PhoneScheduleSheet({ open, onOpenChange, schedules, scheduleId, onScheduleId, onManage, onNew, onDay, accounts, blocked, onConfirm, onSaveDraft, onPublishNow }: {
  open: boolean; onOpenChange: (open: boolean) => void; schedules: readonly Schedule[]; scheduleId: string; onScheduleId: (id: string) => void; onManage: () => void; onNew: () => void; onDay?: string | null;
  accounts: number; blocked: boolean; onConfirm: (target: Target) => Promise<void>; onSaveDraft: () => void; onPublishNow: () => void;
}) {
  const t = useTranslations("SocialPublish.phone"), s = useTranslations("SocialPublish.schedule");
  const [mode, setMode] = React.useState<"next" | "time">(onDay ? "time" : "next");
  const [zone, setZone] = React.useState(browserTimeZone), zones = React.useMemo(() => timeZones(browserTimeZone()), []);
  const [date, setDate] = React.useState<Date | undefined>(() => onDay ? new Date(`${onDay}T00:00`) : undefined), [time, setTime] = React.useState(onDay ? "09:00" : "");
  const [busy, setBusy] = React.useState(false), [error, setError] = React.useState("");
  const [today] = React.useState(() => dayKey(new Date()));
  const current = schedules.find((item) => item.id === scheduleId);
  const row = "flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50";
  const radio = (on: boolean) => <span aria-hidden="true" className={cn("flex size-7 shrink-0 items-center justify-center rounded-full border-2", on ? "border-foreground bg-foreground text-background" : "border-muted-foreground/50")}>{on && <Check className="size-4" />}</span>;

  async function confirm() {
    setError("");
    let target: Target;
    if (mode === "time") {
      const instant = date && time ? instantFrom(`${dayKey(date)}T${time}`, zone) : null;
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
      <SheetContent side="bottom" className="rounded-t-[25px]" data-testid="phone-schedule-sheet">
        <SheetHeader>
          <SheetTitle className="text-[17px]">{t("scheduleSheet")}</SheetTitle>
          <SheetDescription className="sr-only">{t("scheduleSheet")}</SheetDescription>
        </SheetHeader>
        <div className="space-y-3 px-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-muted-foreground">{t("postingSchedule")}</span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="responsive" className="rounded-xl" data-testid="phone-schedule-menu">{current?.name ?? t("anySchedule")}<ChevronDown aria-hidden="true" className="-me-1 opacity-60" size={16} /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-56">
                {[{ id: "", name: t("anySchedule") }, ...schedules].map((item) => <DropdownMenuItem key={item.id || "any"} className="min-h-11 justify-between" onSelect={() => onScheduleId(item.id)}>
                  {item.name}{item.id === scheduleId && <Check aria-hidden="true" className="opacity-60" size={16} />}</DropdownMenuItem>)}
                <DropdownMenuSeparator />
                <DropdownMenuItem className="min-h-11" onSelect={onNew}><Plus aria-hidden="true" className="opacity-60" size={16} />{s("newSchedule")}</DropdownMenuItem>
                <DropdownMenuItem className="min-h-11" onSelect={onManage}><Settings2 aria-hidden="true" className="opacity-60" size={16} />{t("manageSchedules")}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div role="radiogroup" aria-label={s("how")} className="divide-y overflow-hidden rounded-2xl border">
            <button type="button" role="radio" aria-checked={mode === "next"} className={row} onClick={() => setMode("next")}>
              <CalendarClock aria-hidden="true" className="size-5 shrink-0" />
              <span className="min-w-0 flex-1"><span className="block text-base">{t("nextSlot")}</span>
                <span className="block truncate text-sm text-muted-foreground">{current ? t("nextSlotIn", { schedule: current.name }) : t("nextSlotAny")}</span></span>
              {radio(mode === "next")}
            </button>
            <button type="button" role="radio" aria-checked={mode === "time"} className={row} onClick={() => setMode("time")}>
              <CalendarDays aria-hidden="true" className="size-5 shrink-0" />
              <span className="min-w-0 flex-1"><span className="block text-base">{t("chooseTime")}</span>
                <span className="block truncate text-sm text-muted-foreground">{t("chooseTimeNote")}</span></span>
              {radio(mode === "time")}
            </button>
          </div>
          {mode === "time" && <fieldset className="space-y-3" data-testid="phone-schedule-time">
            <legend className="sr-only">{t("chooseTime")}</legend>
            <div className="flex justify-center rounded-lg border">
              <Calendar mode="single" selected={date} onSelect={setDate} disabled={(candidate) => dayKey(candidate) < today}
                className="rounded-lg [--cell-size:--spacing(11)]" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label htmlFor="phone-schedule-time">{t("time")}</Label>
                <Input id="phone-schedule-time" type="time" className="min-h-11" value={time} onChange={(event) => setTime(event.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="phone-schedule-zone">{s("timeZone")}</Label>
                <NativeSelect id="phone-schedule-zone" value={zone} onChange={(event) => setZone(event.target.value)} className="min-h-11 w-full">
                  {zones.map((value) => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}</NativeSelect></div>
            </div>
          </fieldset>}
          <p className="text-sm text-muted-foreground" data-testid="phone-zone-line">{t("zoneLine", { zone: (mode === "time" ? zone : current?.timezone ?? zone).replace("/", " / "), count: accounts })}</p>
          <div className="divide-y overflow-hidden rounded-2xl border">
            <button type="button" className={row} onClick={() => { onOpenChange(false); onSaveDraft(); }}>
              <FilePen aria-hidden="true" className="size-5 shrink-0" /><span className="flex-1 text-base">{t("saveDraft")}</span><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
            </button>
            <button type="button" className={row} aria-disabled={blocked || undefined} onClick={() => { if (blocked) return; onOpenChange(false); onPublishNow(); }}>
              <Send aria-hidden="true" className="size-5 shrink-0" /><span className="flex-1 text-base">{t("publishNow")}</span><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
            </button>
          </div>
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        </div>
        <div className="border-t p-4">
          <Button type="button" size="responsive" className="w-full rounded-full" aria-disabled={busy || blocked || undefined} onClick={() => { if (!busy && !blocked) void confirm(); }}>
            {busy ? <Spinner /> : <CalendarCheck aria-hidden="true" />}{t("confirm")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
