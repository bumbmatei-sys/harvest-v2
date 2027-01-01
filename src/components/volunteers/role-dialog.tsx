/** Derived from Shadcn UI Kit item form-layout18 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): the shift form's field order, for a team, in the shared quick sheet. Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useOnce } from "@/hooks/use-once";
import { useTranslations } from "next-intl";
import { SaveClash } from "@/components/save-clash";
import { settle, threeWay } from "@/lib/three-way";
import { departmentKeys } from "@/lib/campaign-wizard";
import { X } from "lucide-react";
import type { RosterRole } from "@/lib/volunteer-roster-ui";
import { QuickField, QuickSheet } from "@/components/quick-create/quick-form";
import { AddPeople, type NewPerson } from "./add-people";
import { PersonRow } from "./people";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { RosterContext } from "./volunteers-screen";

type Words = { name: string; department: string; description: string; archived: boolean };

/** Create or edit a team (a volunteer role): name, an optional department, a description and, for a new team, its first people. Archiving is in the team's menu. */
export function RoleDialog({ open, onOpenChange, role, context }: { open: boolean; onOpenChange: (open: boolean) => void; role: RosterRole | null; /** Without the roster (a new team made from a service) there is nobody to pick here. */ context: RosterContext | Pick<RosterContext, "act"> }) {
  const t = useTranslations("Volunteers"), departments = useTranslations("CampaignWizard.departments");
  const fresh = () => ({ name: role?.name ?? "", department: role?.department ?? "", description: role?.description ?? "", archived: role?.archived ?? false });
  // What the form started from: a save names it, so another leader's newer words are not written over.
  const [draft, setDraft] = useState(fresh), [was, setWas] = useState(fresh), [theirs, setTheirs] = useState<Words | null>(null), [invalid, setInvalid] = useState(false), [busy, setBusy] = useState(false);
  const [people, setPeople] = useState<{ person: NewPerson; name: string }[]>([]);
  const once = useOnce();
  const close = (next: boolean) => { if (!next) { once.closed(() => {}); setDraft(fresh()); setWas(fresh()); setTheirs(null); setInvalid(false); setPeople([]); } onOpenChange(next); };

  async function save(from: Words = was, words = draft) {
    const name = words.name.trim();
    if (!name || name.length > 120) { setInvalid(true); return; }
    setBusy(true);
    const body = { action: "role", ...(role ? { id: role.id, archived: words.archived, was: { name: from.name, department: from.department || null, description: from.description, archived: from.archived } } : { people: people.map((item) => item.person) }), name, department: words.department || null, description: words.description.trim() };
    const ok = await context.act(body, undefined,
      (stored) => { const saved = stored as { name: string; department: string | null; description: string; archived: boolean }; setTheirs({ name: saved.name, department: saved.department ?? "", description: saved.description, archived: saved.archived }); }, role ? undefined : once.key(body));
    setBusy(false);
    if (ok) { once.answered({ ok: true }); close(false); }
  }

  if (!open) return null;
  return <QuickSheet formId="team" title={role ? t("roleForm.editTitle") : t("roleForm.newTitle")} submitLabel={t("form.save")} busyLabel={t("form.saving")} busy={busy} error="" onClose={() => close(false)} onSubmit={() => void save()} marker={{ "data-role-dialog": "" }}>
    <div className="flex flex-col gap-[15px]">
      {theirs && <SaveClash disabled={busy}
        theirs={threeWay<Words>(was, draft, theirs).clashes.filter((key) => key !== "archived").map((key) => ({ label: t(`roleForm.${key as "name" | "department" | "description"}`), value: key === "department" ? (theirs.department ? departments(theirs.department as (typeof departmentKeys)[number]) : t("roleForm.noDepartment")) : String(theirs[key]) }))}
        onMine={() => { const words = settle<Words>(was, draft, theirs, "mine"); setDraft(words); setWas(theirs); setTheirs(null); void save(theirs, words); }}
        onTheirs={() => { setDraft(settle<Words>(was, draft, theirs, "theirs")); setWas(theirs); setTheirs(null); }} />}
      <QuickField id="role-name" label={t("roleForm.name")}><Input id="role-name" required maxLength={120} value={draft.name} aria-invalid={invalid || undefined} onChange={(event) => { setInvalid(false); setDraft({ ...draft, name: event.target.value }); }} />
        {invalid && <FieldError>{t("roleForm.nameIssue")}</FieldError>}</QuickField>
      <QuickField id="role-department" label={t("roleForm.department")}><NativeSelect id="role-department" className="w-full" value={draft.department} onChange={(event) => setDraft({ ...draft, department: event.target.value })}>
        <NativeSelectOption value="">{t("roleForm.noDepartment")}</NativeSelectOption>
        {departmentKeys.map((key) => <NativeSelectOption key={key} value={key}>{departments(key)}</NativeSelectOption>)}
      </NativeSelect></QuickField>
      <QuickField id="role-description" label={t("roleForm.description")}><Textarea id="role-description" rows={3} maxLength={2000} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></QuickField>
      {!role && "me" in context && <Field className="gap-[7px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <FieldTitle className="text-muted-foreground text-xs font-medium">{t("teams.volunteers")}</FieldTitle>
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
    </div>
  </QuickSheet>;
}
