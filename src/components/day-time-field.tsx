/** Reuse only: the shared DatePicker beside a time input (moved from the event builder so Services uses the same pair). */
"use client";
import { useTranslations } from "next-intl";
import { DatePicker } from "@/components/date-field";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/** A day and a time that together are one "YYYY-MM-DDTHH:mm". */
export function DayTimeField({ id, label, value, onChange, disabled, invalid }: { id: string; label: string; value: string; onChange: (value: string) => void; disabled?: boolean; invalid?: boolean }) {
  const t = useTranslations("EventBuilder"), day = value.slice(0, 10), time = value.slice(11, 16);
  return <div className="grid grid-cols-[minmax(0,1fr)_8.5rem] items-end gap-2" data-invalid={invalid || undefined}>
    <Field><FieldLabel htmlFor={`${id}-day`}>{label}</FieldLabel>
      <DatePicker id={`${id}-day`} required value={day} disabled={disabled} onChange={(next) => onChange(`${next}T${time || "10:00"}`)} className="h-12 lg:min-h-12" /></Field>
    <Input id={`${id}-time`} type="time" aria-label={t("timeOf", { what: label })} value={time} disabled={disabled} required aria-invalid={invalid || undefined} onChange={(event) => onChange(`${day}T${event.target.value}`)} />
  </div>;
}
