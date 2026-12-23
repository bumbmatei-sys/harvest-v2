/** Harvest composition on the Settings form rows (FieldCard, st-field) and shadcn Input, NativeSelect and Button; no kit code of its own. */
"use client";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { CardField, FieldCard } from "@/components/settings/field-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { byWeek, dayName, serviceLimits, serviceReady, weekDays, type ServiceDraft } from "@/lib/church-services";
import { draftKey } from "@/lib/ministry-page";

/** A location's services as rows of day, time and name, shown in the order of the person's week. */
export function ServiceRows({ rows, onChange, onBlur }: { rows: ServiceDraft[]; onChange: (rows: ServiceDraft[]) => void; onBlur: () => void }) {
  const t = useTranslations("SettingsScreens.services"), locale = useLocale();
  const [days] = useState(() => weekDays(typeof navigator === "undefined" ? undefined : navigator.language));
  const set = (key: string, change: Partial<ServiceDraft>) => onChange(rows.map((row) => row.key === key ? { ...row, ...change } : row));
  // A day chosen or a row removed is saved at once: leaving right after must not lose it.
  const now = (change: () => void) => { change(); onBlur(); };
  return <div data-service-rows="">
    {byWeek(rows, days).map((row, index) => <FieldCard key={row.key} title={t("service", { n: index + 1 })}>
      <CardField label={t("day")}>{(id) => <NativeSelect id={id} value={String(row.day)} onChange={(event) => now(() => set(row.key, { day: Number(event.target.value) }))}>
        {days.map((day) => <NativeSelectOption key={day} value={String(day)}>{dayName(day, locale)}</NativeSelectOption>)}</NativeSelect>}</CardField>
      <CardField label={t("time")}>{(id) => <Input id={id} type="time" value={row.time} onChange={(event) => set(row.key, { time: event.target.value })} onBlur={onBlur} />}</CardField>
      <CardField label={t("name")}>{(id) => <><Input id={id} value={row.name} maxLength={serviceLimits.name} placeholder={t("namePlaceholder")} onChange={(event) => set(row.key, { name: event.target.value })} onBlur={onBlur} />
        {!serviceReady(row) && <p role="status" className="text-xs text-muted-foreground">{t("unfinished")}</p>}</>}</CardField>
      <button type="button" className="st-textbtn st-danger w-full" onClick={() => now(() => onChange(rows.filter((item) => item.key !== row.key)))}><X aria-hidden="true" className="size-4" />{t("remove", { n: index + 1 })}</button>
    </FieldCard>)}
    <div className="st-stack"><Button type="button" variant="outline" className="min-h-12 w-full rounded-xl" disabled={rows.length >= serviceLimits.rows}
      onClick={() => onChange([...rows, { key: draftKey(), day: 7, time: "10:00", name: "" }])}><Plus aria-hidden="true" />{t("add")}</Button></div>
  </div>;
}
