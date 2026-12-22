"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { sheetPrimary } from "@/components/personal/tool-screen";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { request } from "@/hooks/use-request";
import { notify } from "@/lib/toast";

const isoDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
/** The person's own today and next Sunday (today when it is one). */
const visitDays = () => { const now = new Date(); return { today: isoDay(now), sunday: isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + (7 - now.getDay()) % 7)) }; };

/** The Sunday service's time as HH:MM: the first Sunday service, else a free line that names Sunday (or no day) and reads as a clock time; else empty. */
export function sundayTime(services: { day: number; time: string }[], lines: string[]) {
  const first = services.filter((service) => service.day === 7).map((service) => service.time).sort()[0];
  if (first) return first;
  for (const entry of lines) {
    if (/(mon|tue|wed|thu|fri|sat)/i.test(entry) && !/sun/i.test(entry)) continue;
    const clock = /(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/i.exec(entry) ?? /(\d{1,2})[:.](\d{2})/.exec(entry);
    if (!clock) continue;
    const half = clock[3]?.toLowerCase(), hour = half ? Number(clock[1]) % 12 + (half === "pm" ? 12 : 0) : Number(clock[1]), minute = Number(clock[2] ?? 0);
    if (hour < 24 && minute < 60) return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }
  return "";
}

/** Plan a visit: a personal calendar event, filled in with the church, the person's next Sunday and the Sunday service time. */
export function VisitSheet({ open, onOpenChange, church, time }: { open: boolean; onOpenChange: (open: boolean) => void; church: string; time: string }) {
  const t = useTranslations("MyChurches"), shell = useTranslations("ComponentsAppShell");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function add(form: FormData) {
    setBusy(true); setError("");
    const result = await request("/api/account/reminders", { method: "POST", body: { action: "create", title: String(form.get("title") ?? "").trim(), dueOn: String(form.get("date") ?? ""), dueTime: String(form.get("time") ?? "") || null } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    notify.success(t("visitAdded"));
    onOpenChange(false);
  }
  return <PhoneSheet open={open} onOpenChange={(next) => { if (!busy) { setError(""); onOpenChange(next); } }}>
    {open && <PhoneSheetContent title={t("visitSheetTitle")} closeLabel={shell("phoneBack")} className="max-h-[92dvh]">
      <form className="flex flex-col gap-4 pt-3 pb-2 [&_input]:h-11" data-church-visit="" onSubmit={(event) => { event.preventDefault(); void add(new FormData(event.currentTarget)); }}>
        <Field className="gap-1.5"><FieldLabel htmlFor="visit-title">{t("visitName")}</FieldLabel><Input id="visit-title" name="title" required maxLength={200} autoComplete="off" defaultValue={church.slice(0, 200)} /></Field>
        <div className="grid grid-cols-2 gap-2.5">
          <Field className="gap-1.5"><FieldLabel htmlFor="visit-date">{t("visitDate")}</FieldLabel><Input id="visit-date" name="date" type="date" required min={visitDays().today} defaultValue={visitDays().sunday} /></Field>
          <Field className="gap-1.5"><FieldLabel htmlFor="visit-time">{t("visitTime")}</FieldLabel><Input id="visit-time" name="time" type="time" defaultValue={time} /></Field>
        </div>
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        <Button type="submit" disabled={busy} className={sheetPrimary}>{t("visitSave")}</Button>
      </form>
    </PhoneSheetContent>}
  </PhoneSheet>;
}
