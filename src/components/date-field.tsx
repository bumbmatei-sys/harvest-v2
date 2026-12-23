/** Derived from Shadcn UI Kit item form-layout8 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Giving screens). Local changes: docs/ui-sources.md. The one date control of our forms, moved out of the giving dialogs. */
"use client";

import { useId, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar, usePreloadCalendar } from "@/components/lazy-calendar";
import { Field, FieldLabel } from "@/components/ui/field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** A calendar day as YYYY-MM-DD and back, in local time: a day has no time zone. */
const fromIso = (value: string) => { const [y, m, d] = value.split("-").map(Number); return new Date(y!, m! - 1, d); };
const isoDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export type DatePickerProps = {
  id?: string;
  /** The form field the day is sent under, as YYYY-MM-DD ("" when none). */
  name?: string;
  /** Controlled use: the day as YYYY-MM-DD or "". Otherwise `defaultValue` starts it. */
  value?: string; defaultValue?: string; onChange?: (value: string) => void;
  /** A required day cannot be cleared by choosing it again. */
  required?: boolean; min?: string; max?: string; disabled?: boolean; className?: string;
};

/** The control alone, for a form that draws its own label. The day reads in the person's language. */
export function DatePicker({ id, name, value, defaultValue, onChange, required, min, max, disabled, className }: DatePickerProps) {
  usePreloadCalendar();
  const t = useTranslations("Calendar"), format = useFormatter();
  const [own, setOwn] = useState(defaultValue ?? ""), [open, setOpen] = useState(false);
  const current = value ?? own, day = current ? fromIso(current) : undefined;
  const field = useRef<HTMLInputElement>(null);
  const shown = useId();
  function choose(next: Date | undefined) {
    // The sheet asks before closing on a form whose fields changed: it hears of this one before the value moves.
    field.current?.dispatchEvent(new Event("beforeinput", { bubbles: true }));
    const iso = next ? isoDay(next) : "";
    setOwn(iso); onChange?.(iso); setOpen(false);
  }
  const outside = [...(min ? [{ before: fromIso(min) }] : []), ...(max ? [{ after: fromIso(max) }] : [])];
  return <>
    <input ref={field} type="text" name={name} value={current} readOnly tabIndex={-1} className="hidden" />
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" disabled={disabled} data-date-field={current} aria-describedby={shown}
          className={cn("min-h-11 w-full justify-between font-normal lg:min-h-9", !day && "text-muted-foreground", className)}>
          {/* A label names the button, so the chosen day is read as its description. */}
          <span id={shown}>{day ? format.dateTime(day, { dateStyle: "medium" }) : t("pickDate")}</span>
          <CalendarIcon aria-hidden="true" className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start" collisionPadding={4}>
        {/* 44px days on a phone, never wider than the screen. */}
        <Calendar mode="single" autoFocus required={required} selected={day} defaultMonth={day ?? (min ? fromIso(min) : new Date())} disabled={outside} onSelect={choose}
          className="max-lg:p-1.5 max-lg:[--cell-size:min(2.75rem,calc((100vw-1.5rem)/7))]" />
      </PopoverContent>
    </Popover>
  </>;
}

/** Label and control, as the giving forms draw them. */
export function DateField({ label, optional, ...props }: DatePickerProps & { label: string; optional?: string }) {
  const generated = useId(), id = props.id ?? generated;
  return <Field>
    <FieldLabel htmlFor={id}>{label}{optional && <>{" "}<span className="text-muted-foreground font-normal">{optional}</span></>}</FieldLabel>
    <DatePicker {...props} id={id} />
  </Field>;
}
