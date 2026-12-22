/** Derived from Shadcn UI Kit item form-layout18 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): the same FieldGroup and footer as the shift form, for a team. Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { phoneFormDialog } from "@/lib/phone-form";
import { departmentKeys } from "@/lib/campaign-wizard";
import { X } from "lucide-react";
import type { RosterRole } from "@/lib/volunteer-roster-ui";
import { AddPeople, type NewPerson } from "./add-people";
import { PersonRow } from "./people";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import type { RosterContext } from "./volunteers-screen";

/** Create or edit a team (a volunteer role): name, an optional department, a description and, for a new team, its first people. Archiving is in the team's menu. */
export function RoleDialog({ open, onOpenChange, role, context }: { open: boolean; onOpenChange: (open: boolean) => void; role: RosterRole | null; context: RosterContext }) {
  const t = useTranslations("Volunteers"), departments = useTranslations("CampaignWizard.departments");
  const fresh = () => ({ name: role?.name ?? "", department: role?.department ?? "", description: role?.description ?? "" });
  const [draft, setDraft] = useState(fresh), [invalid, setInvalid] = useState(false), [busy, setBusy] = useState(false);
  const [people, setPeople] = useState<{ person: NewPerson; name: string }[]>([]);
  const close = (next: boolean) => { if (!next) { setDraft(fresh()); setInvalid(false); setPeople([]); } onOpenChange(next); };

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name || name.length > 120) { setInvalid(true); return; }
    setBusy(true);
    const ok = await context.act({ action: "role", ...(role ? { id: role.id, archived: role.archived } : { people: people.map((item) => item.person) }), name, department: draft.department || null, description: draft.description.trim() });
    setBusy(false);
    if (ok) close(false);
  }

  return <Dialog open={open} onOpenChange={close}>
    <DialogContent data-phone-form className={cn("max-h-[90dvh] overflow-y-auto sm:max-w-lg", phoneFormDialog)} data-role-dialog="">
      <DialogHeader><DialogTitle>{role ? t("roleForm.editTitle") : t("roleForm.newTitle")}</DialogTitle></DialogHeader>
      <form onSubmit={(event) => void save(event)} noValidate className="space-y-6">
        <FieldGroup className="gap-5">
          <Field data-invalid={invalid || undefined}>
            <FieldLabel htmlFor="role-name">{t("roleForm.name")}</FieldLabel>
            <Input id="role-name" className="min-h-11 lg:min-h-9" maxLength={120} value={draft.name} aria-invalid={invalid || undefined} onChange={(event) => { setInvalid(false); setDraft({ ...draft, name: event.target.value }); }} />
            {invalid && <FieldError>{t("roleForm.nameIssue")}</FieldError>}
          </Field>
          <Field>
            <FieldLabel htmlFor="role-department">{t("roleForm.department")}</FieldLabel>
            <NativeSelect id="role-department" className="max-lg:min-h-11" value={draft.department} onChange={(event) => setDraft({ ...draft, department: event.target.value })}>
              <NativeSelectOption value="">{t("roleForm.noDepartment")}</NativeSelectOption>
              {departmentKeys.map((key) => <NativeSelectOption key={key} value={key}>{departments(key)}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor="role-description">{t("roleForm.description")}</FieldLabel>
            <Textarea id="role-description" rows={3} maxLength={2000} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
          </Field>
          {!role && <Field>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <FieldTitle>{t("teams.volunteers")}</FieldTitle>
              <div className="flex flex-wrap items-center gap-1">
                <AddPeople context={context} exclude={people.map((item) => item.person)} onAdd={(person, name) => { setPeople((list) => [...list, { person, name }]); return true; }} />
              </div>
            </div>
            {people.length > 0 && <ul className="divide-y" data-new-team-people="">{people.map(({ person, name }) => <li key={"userId" in person ? person.userId : person.contactId}>
              <PersonRow name={name} you={"userId" in person && person.userId === context.me}>
                <Button type="button" variant="ghost" size="icon" className="ms-auto max-lg:size-11" aria-label={t("teams.removeName", { name })}
                  onClick={() => setPeople((list) => list.filter((item) => item.person !== person))}><X aria-hidden="true" /></Button>
              </PersonRow>
            </li>)}</ul>}
          </Field>}
        </FieldGroup>
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" className="min-h-11 w-full sm:w-auto lg:min-h-9" disabled={busy} onClick={() => close(false)}>{t("form.cancel")}</Button>
          <Button type="submit" className="min-h-11 w-full sm:w-auto lg:min-h-9" disabled={busy}>{busy && <Spinner />}{busy ? t("form.saving") : t("form.save")}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
