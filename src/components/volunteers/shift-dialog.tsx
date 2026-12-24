/** Derived from Shadcn UI Kit item form-layout18 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): the event form's FieldGroup (title, a start and end pair with a clock addon, a checkbox row, since removed with self sign-up) and its stacked-then-row footer. The kit's react-hook-form and time combobox are not used; the start and end are the Harvest event form's datetime-local fields. Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ClockIcon, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { phoneFormDialog } from "@/lib/phone-form";
import { blankShift, shiftBody, shiftDraft, shiftIssues, type RosterRole, type RosterSlot, type ShiftDraft, type ShiftIssue } from "@/lib/volunteer-roster-ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import type { RosterAct } from "./volunteers-screen";

/** Create or edit one shift: title, team, start and end in the ministry's time zone, and how many people. */
export function ShiftDialog({ open, onOpenChange, slot, roles, day, timeZone, act, onNewTeam }: {
  open: boolean; onOpenChange: (open: boolean) => void; slot: RosterSlot | null; roles: RosterRole[]; day: string; timeZone: string; act: RosterAct; onNewTeam: () => void;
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

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const body = shiftBody(draft, timeZone);
    if (!body) { setShown(shiftIssues(draft, timeZone)); return; }
    setBusy(true);
    const ok = await act(ofService ? { action: "places", slotId: slot!.id, needed: body.needed } : body);
    setBusy(false);
    if (ok) close(false);
  }
  const error = (key: ShiftIssue | undefined) => key ? <FieldError>{t(`form.issues.${key}`)}</FieldError> : null;

  return <Dialog open={open} onOpenChange={close}>
    <DialogContent data-phone-form className={cn("max-h-[90dvh] overflow-y-auto sm:max-w-lg", phoneFormDialog)} data-shift-dialog="">
      <DialogHeader><DialogTitle>{slot ? t("form.editTitle") : t("form.newTitle")}</DialogTitle></DialogHeader>
      <form onSubmit={(event) => void save(event)} noValidate className="space-y-6">
        <FieldGroup className="gap-5">
          {/* A shift needs a team: with none yet, making one is the first thing to do. */}
          {!options.length && <Button type="button" variant="outline" className="min-h-11 justify-start" onClick={onNewTeam} data-shift-new-team=""><Plus aria-hidden="true" />{t("newRole")}</Button>}
          <Field data-invalid={issue("title") ? true : undefined}>
            <FieldLabel htmlFor="shift-title">{t("form.title")}</FieldLabel>
            <Input id="shift-title" className="min-h-11 lg:min-h-9" maxLength={120} disabled={ofService} value={draft.title} aria-invalid={issue("title") ? true : undefined} onChange={(event) => set({ title: event.target.value })} />
            {error(issue("title"))}
          </Field>
          <Field data-invalid={issue("role") ? true : undefined}>
            <FieldLabel htmlFor="shift-role">{t("form.role")}</FieldLabel>
            <NativeSelect id="shift-role" className="max-lg:min-h-11" disabled={ofService} value={draft.roleId} aria-invalid={issue("role") ? true : undefined} onChange={(event) => set({ roleId: event.target.value })}>
              {!options.length && <NativeSelectOption value="">{t("form.noRoles")}</NativeSelectOption>}
              {options.map((role) => <NativeSelectOption key={role.id} value={role.id}>{role.name}</NativeSelectOption>)}
            </NativeSelect>
            {error(issue("role"))}
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field data-invalid={issue("start") ? true : undefined}>
              <FieldLabel htmlFor="shift-start">{t("form.start")}</FieldLabel>
              <InputGroup className="max-lg:min-h-11"><InputGroupAddon><ClockIcon aria-hidden="true" /></InputGroupAddon>
                <InputGroupInput id="shift-start" type="datetime-local" className="max-lg:min-h-11" disabled={ofService} value={draft.startsAt} aria-invalid={issue("start") ? true : undefined} onChange={(event) => set({ startsAt: event.target.value })} /></InputGroup>
              {error(issue("start"))}
            </Field>
            <Field data-invalid={issue("end", "order") ? true : undefined}>
              <FieldLabel htmlFor="shift-end">{t("form.end")}</FieldLabel>
              <InputGroup className="max-lg:min-h-11"><InputGroupAddon><ClockIcon aria-hidden="true" /></InputGroupAddon>
                <InputGroupInput id="shift-end" type="datetime-local" className="max-lg:min-h-11" disabled={ofService} value={draft.endsAt} aria-invalid={issue("end", "order") ? true : undefined} onChange={(event) => set({ endsAt: event.target.value })} /></InputGroup>
              {error(issue("end", "order"))}
            </Field>
          </div>
          <Field data-invalid={issue("needed") ? true : undefined}>
            <FieldLabel htmlFor="shift-needed">{t("form.needed")}</FieldLabel>
            <Input id="shift-needed" type="number" inputMode="numeric" min={1} max={500} className="min-h-11 w-32 lg:min-h-9" value={draft.needed} aria-invalid={issue("needed") ? true : undefined} onChange={(event) => set({ needed: event.target.value })} />
            {error(issue("needed"))}
          </Field>
        </FieldGroup>
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" className="min-h-11 w-full sm:w-auto lg:min-h-9" disabled={busy} onClick={() => close(false)}>{t("form.cancel")}</Button>
          <Button type="submit" className="min-h-11 w-full sm:w-auto lg:min-h-9" disabled={busy || !options.length}>{busy && <Spinner />}{busy ? t("form.saving") : t("form.save")}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
