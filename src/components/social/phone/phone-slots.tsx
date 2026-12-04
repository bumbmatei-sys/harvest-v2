/** Derived from Shadcn UI Kit item toggle5 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { nextRow, weekOrder, type SlotRow } from "@/lib/social/phone-publish";

/**
 * Queue slots on phones (Eden 02 and 15): one row per posting time with its M T W T F S S day pills and a delete icon, then "Add posting time".
 * The rows are the same weekly slots the desktop edits one by one.
 */
export function PhoneSlots({ rows, onChange }: { rows: readonly SlotRow[]; onChange: (rows: SlotRow[]) => void }) {
  const t = useTranslations("SocialPhone.slots"), s = useTranslations("SocialPublish.schedules");
  const dayName = (day: number, style: "narrow" | "long") => new Intl.DateTimeFormat("en", { weekday: style, timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 7 + day)));
  const patch = (index: number, next: Partial<SlotRow>) => onChange(rows.map((row, i) => i === index ? { ...row, ...next } : row));
  return (
    <fieldset className="space-y-3" data-testid="phone-slots">
      <legend className="mb-2 text-sm font-medium">{t("title")}</legend>
      <ul className="m-0 list-none divide-y rounded-2xl border p-0">
        {rows.map((row, index) => (
          <li key={index} className="space-y-3 p-3" data-testid="phone-slot">
            <div className="flex items-center justify-between gap-2">
              <Input type="time" required aria-label={s("time")} value={row.time} onChange={(event) => patch(index, { time: event.target.value })} className="h-11 w-36 text-base font-semibold" />
              <Button type="button" variant="ghost" size="icon-responsive" aria-label={s("removeSlot")} disabled={rows.length === 1} onClick={() => onChange(rows.filter((_, i) => i !== index))}><Trash2 aria-hidden="true" /></Button>
            </div>
            <ToggleGroup type="multiple" variant="outline" value={row.days.map(String)} aria-label={t("days", { time: row.time })}
              onValueChange={(value) => patch(index, { days: weekOrder.filter((day) => value.includes(String(day))) })} className="grid w-full grid-cols-7">
              {weekOrder.map((day) => (
                <ToggleGroupItem key={day} value={String(day)} aria-label={dayName(day, "long")} className="h-11 min-w-0 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
                  <span aria-hidden="true">{dayName(day, "narrow")}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </li>
        ))}
      </ul>
      <Button type="button" variant="ghost" size="responsive" className="w-full justify-start" onClick={() => onChange([...rows, nextRow(rows)])}><Plus aria-hidden="true" />{t("add")}</Button>
    </fieldset>
  );
}
