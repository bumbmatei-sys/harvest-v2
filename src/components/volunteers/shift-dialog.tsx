/** Derived from Shadcn UI Kit item form-layout18 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): the event form's field order (title, team, a start and end pair, how many). It now sits in the shared quick sheet; the start and end are the shared date field with a time of day. Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { blankShift, shiftBody, shiftDraft, shiftIssues, type RosterRole, type RosterSlot, type ShiftDraft, type ShiftIssue } from "@/lib/volunteer-roster-ui";
import { DatePicker } from "@/components/date-field";
import { QuickField, QuickSheet } from "@/components/quick-create/quick-form";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { RosterAct } from "./volunteers-screen";

/** Create or edit one shift: title, team, start and end in the ministry's time zone, and how many people. */
export function ShiftDialog({ open, onOpenChange, slot, roles, day, timeZone, act }: {
  open: boolean; onOpenChange: (open: boolean) => void; slot: RosterSlot | null; roles: RosterRole[]; day: string; timeZone: string; act: RosterAct;
}) {
  const t = useTranslations("Volunteers");
  const fresh = () => slot ? shiftDraft(slot, timeZone) : blankShift(roles[0]?.id ?? "", day);
  // A service's shift takes its name, team and time from the service; only the places are set here.
  const ofService = Boolean(slot?.serviceId);
  const [draft, setDraft] = useState<ShiftDraft>(fresh), [shown, setShown] = useState<ShiftIssue[]>([]), [busy, setBusy] = useState(false);
  const set = (patch: Partial<ShiftDraft>) => { setDraft((current) => ({ ...current, ...patch })); setShown([]); };
  const issue = (...keys: ShiftIssue[]) => keys.find((key) => shown.includes(key));
  const close = (next: boolean) => { if (!next) { setDraft(fresh()); setShown([]); } onOpenChange(next); };
  // A role of the edited shift that is archived still shows, so the select never silently changes team.
  const options = slot && !roles.some((role) => role.id === slot.roleId) ? [...roles, { id: slot.roleId, name: t("noRole") }] : roles;

  async function save() {
    const body = shiftBody(draft, timeZone);
    if (!body) { setShown(shiftIssues(draft, timeZone)); return; }
    setBusy(true);
    const ok = await act(ofService ? { action: "places", slotId: slot!.id, needed: body.needed } : body);
    setBusy(false);
    if (ok) close(false);
  }
  const error = (key: ShiftIssue | undefined) => key ? <FieldError>{t(`form.issues.${key}`)}</FieldError> : null;
  // The draft keeps "day T time"; the day and the time are two fields over it. An end with no day yet takes the start's day.
  const part = (value: string) => { const [date = "", time = ""] = value.split("T"); return { date, time }; };
  const starts = part(draft.startsAt), ends = part(draft.endsAt);
  const when = (id: "start" | "end", label: string, timeLabel: string, value: { date: string; time: string }, invalid: boolean, change: (next: { date: string; time: string }) => void) => <div className="grid grid-cols-2 gap-[10px]">
    <QuickField id={`shift-${id}`} label={label}><DatePicker id={`shift-${id}`} required disabled={ofService} value={value.date} onChange={(date) => change({ ...value, date })} /></QuickField>
    <QuickField id={`shift-${id}-time`} label={timeLabel}><Input id={`shift-${id}-time`} type="time" disabled={ofService} value={value.time} aria-invalid={invalid ? true : undefined} onChange={(event) => change({ ...value, time: event.target.value })} /></QuickField>
  </div>;

  if (!open) return null;
  return <QuickSheet formId="shift" title={slot ? t("form.editTitle") : t("form.newTitle")} submitLabel={t("form.save")} busyLabel={t("form.saving")} busy={busy} submitDisabled={!options.length} error="" onClose={() => close(false)} onSubmit={() => void save()}>
    <div className="flex flex-col gap-[15px]" data-shift-dialog="">
      <QuickField id="shift-title" label={t("form.title")}><Input id="shift-title" maxLength={120} disabled={ofService} value={draft.title} aria-invalid={issue("title") ? true : undefined} onChange={(event) => set({ title: event.target.value })} />{error(issue("title"))}</QuickField>
      <QuickField id="shift-role" label={t("form.role")}><NativeSelect id="shift-role" className="w-full" disabled={ofService} value={draft.roleId} aria-invalid={issue("role") ? true : undefined} onChange={(event) => set({ roleId: event.target.value })}>
        {!options.length && <NativeSelectOption value="">{t("form.noRoles")}</NativeSelectOption>}
        {options.map((role) => <NativeSelectOption key={role.id} value={role.id}>{role.name}</NativeSelectOption>)}
      </NativeSelect>{error(issue("role"))}</QuickField>
      {when("start", t("form.start"), t("form.startTime"), starts, Boolean(issue("start")), (next) => set({ startsAt: `${next.date}T${next.time}`, ...(ends.date ? {} : { endsAt: `${next.date}T${ends.time}` }) }))}
      {error(issue("start"))}
      {when("end", t("form.end"), t("form.endTime"), ends, Boolean(issue("end", "order")), (next) => set({ endsAt: `${next.date}T${next.time}` }))}
      {error(issue("end", "order"))}
      <QuickField id="shift-needed" label={t("form.needed")}><Input id="shift-needed" type="number" inputMode="numeric" min={1} max={500} className="w-32" value={draft.needed} aria-invalid={issue("needed") ? true : undefined} onChange={(event) => set({ needed: event.target.value })} />{error(issue("needed"))}</QuickField>
    </div>
  </QuickSheet>;
}
