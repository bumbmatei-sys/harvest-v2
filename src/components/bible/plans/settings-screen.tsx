/** Harvest-owned composition: the shared PhoneDetailHeader, shadcn Item, Switch, Input, Progress and Button. Notes: docs/ui-sources. */
"use client";
import { printableDay } from "@/lib/calendar-day";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Lock } from "lucide-react";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { addDays, nextDay } from "@/lib/reading-plan";
import { PlanCover } from "./plan-cover";
import { StopDialog } from "./plan-menu";
import { planHref } from "./plan-rows";
import { usePlanRequest } from "./use-plan-request";
import { goUp } from "@/lib/go-up";

export type PlanSettings = { id: string; title: string; cover: string | null; total: number; done: number[]; startDate: string; reminderAt: string | null };
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function SettingsScreen({ plan }: { plan: PlanSettings }) {
  const t = useTranslations("ReadingPlans"), format = useFormatter(), router = useRouter(), { busy, send } = usePlanRequest();
  const [on, setOn] = useState(plan.reminderAt !== null), [time, setTime] = useState(plan.reminderAt ?? "08:00"), [confirm, setConfirm] = useState(false);
  const url = `/api/account/reading-plans/${plan.id}`;
  const read = plan.done.filter((day) => day <= plan.total).length;
  const date = (day: string) => format.dateTime(printableDay(day), { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
  // The last value the server took and the last one the person chose (a time, or null for no reminder), kept here: the page's own refresh never
  // decides what still needs saving. One save runs at a time and a later choice is sent when it ends, so the field is never turned off.
  const saved = useRef(plan.reminderAt), wanted = useRef(plan.reminderAt), saving = useRef(false), pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  async function remind(next: boolean, at: string) {
    clearTimeout(pause.current);
    setOn(next); setTime(at);
    wanted.current = next ? at : null;
    if (saving.current || wanted.current === saved.current) return;
    saving.current = true;
    while (wanted.current !== saved.current) {
      const value = wanted.current;
      if (!await send(url, "PATCH", { reminder: value ? { at: value, zone: zone() } : null })) {
        wanted.current = saved.current; setOn(saved.current !== null); setTime(saved.current ?? "08:00"); break;
      }
      saved.current = value;
    }
    saving.current = false;
    router.refresh();
  }
  // A typed time is saved after a short pause too, and at once when the screen is left: losing focus without a blur must not drop it.
  function type(value: string) {
    setTime(value); clearTimeout(pause.current);
    if (!value) return;
    wanted.current = value;
    pause.current = setTimeout(() => void remind(true, value), 800);
  }
  useEffect(() => {
    // Leaving with something not yet sent: the request outlives the page.
    const flush = () => {
      clearTimeout(pause.current);
      const value = wanted.current;
      // While a save is running the later choice is sent now too: a page that is closing never gets to send it after.
      if (!saving.current && value === saved.current) return;
      if (!saving.current) saved.current = value;
      void fetch(url, { method: "PATCH", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reminder: value ? { at: value, zone: zone() } : null }) });
    };
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); flush(); };
  }, [url]);
  async function stop() {
    if (!await send(url, "DELETE")) return;
    router.replace("/bible/plans");
    router.refresh();
  }
  const card = "rounded-2xl border bg-card px-4 py-3 shadow-soft";
  return <div className="mx-auto w-full max-w-md" data-plan-settings="">
    <div className="-mx-4 lg:mx-0"><PhoneDetailHeader title={t("planSettings")} backLabel={t("back")} onBack={() => goUp(router, `${planHref(plan.id)}/overview`)} /></div>
    <div className="space-y-4 pt-3">
      <div className="flex items-center gap-3">
        <span className="size-16 shrink-0 overflow-hidden rounded-xl"><PlanCover id={plan.id} title={plan.title} cover={plan.cover} /></span>
        <div className="min-w-0"><h1 className="line-clamp-2 text-base font-semibold">{plan.title}</h1>
          <p className="flex items-center gap-1 text-xs text-muted-foreground"><Lock aria-hidden="true" className="size-3" />{t("private")}</p></div>
      </div>
      <div className={card}>
        <div className="relative flex min-h-11 items-center justify-between gap-3">
          <Label htmlFor="plan-reminder" className="text-[15px]">{t("reminder")}</Label>
          <Switch id="plan-reminder" className="after:absolute after:inset-0 after:content-['']" checked={on} onCheckedChange={(next) => void remind(next, time)} />
        </div>
        {on && <div className="flex min-h-11 items-center justify-between gap-3 border-t pt-2">
          <Label htmlFor="plan-reminder-time" className="text-sm">{t("reminderTime")}</Label>
          <Input id="plan-reminder-time" type="time" className="h-11 w-32" value={time} onChange={(event) => type(event.target.value)} onBlur={(event) => { if (event.target.value) void remind(true, event.target.value); }} />
        </div>}
      </div>
      <div className={`${card} space-y-2`}>
        <p className="text-[15px] font-semibold">{t("dayOf", { day: nextDay(plan.done, plan.total), total: plan.total })}</p>
        <Progress value={(read / plan.total) * 100} aria-label={t("progressLabel")} />
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t("startedOn")}</dt><dd>{date(plan.startDate)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t("endsOn")}</dt><dd>{date(addDays(plan.startDate, plan.total - 1))}</dd></div>
        </dl>
      </div>
      <Button type="button" variant="outline" className="min-h-12 w-full rounded-full text-destructive" disabled={busy} onClick={() => setConfirm(true)}>{t("stopPlan")}</Button>
      <StopDialog open={confirm} onOpenChange={setConfirm} onStop={() => void stop()} />
    </div>
  </div>;
}
