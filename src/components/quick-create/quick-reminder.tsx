"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { useRequest } from "@/hooks/use-request";
import { dayOf, reminderSavedEvent } from "@/lib/personal-calendar";
import { notify } from "@/lib/toast";
import { DatePicker } from "@/components/date-field";
import { QuickField, QuickSheet } from "./quick-form";

/** The personal Reminder (navigation reference `form()`): the person's own reminder on their calendar (`/api/account/reminders`). Nothing is sent to anyone. */
export function QuickReminder({ onClose }: { onClose: () => void }) {
  const t = useTranslations("QuickCreate"), tasks = useTranslations("Tasks"), request = useRequest(), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [start] = useState(() => document.querySelector('[data-calendar-week] [aria-pressed="true"]')?.getAttribute("data-day") ?? dayOf(new Date()));
  async function submit(form: FormData) {
    setBusy(true); setError("");
    const dueOn = String(form.get("date") ?? "");
    const result = await request("/api/account/reminders", { method: "POST", body: { action: "create", title: String(form.get("title") ?? "").trim(), dueOn, dueTime: String(form.get("time") ?? "") || null } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    notify.success(t("reminderSaved"));
    window.dispatchEvent(new CustomEvent(reminderSavedEvent, { detail: dueOn }));
    onClose(); router.refresh();
  }
  return <QuickSheet formId="myReminder" title={t("personalReminderTitle")} submitLabel={t("saveReminder")} busyLabel={tasks("saving")} busy={busy} error={error} onClose={onClose} onSubmit={(form) => void submit(form)}>
    <QuickField id="qr-title" label={t("remindMeTo")}><Input id="qr-title" name="title" required maxLength={200} autoComplete="off" /></QuickField>
    <div className="grid grid-cols-2 gap-3">
      <QuickField id="qr-date" label={t("date")}><DatePicker id="qr-date" name="date" required defaultValue={start} /></QuickField>
      <QuickField id="qr-time" label={t("time")} optional={t("optional")}><Input id="qr-time" name="time" type="time" /></QuickField>
    </div>
  </QuickSheet>;
}
