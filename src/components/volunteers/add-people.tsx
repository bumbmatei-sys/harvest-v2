/** Derived from Shadcn UI Kit item list-block24 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): the team sheet's two add controls, moved here to be shared with the new team form. Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { Contact, UserPlus } from "lucide-react";
import { RecordPicker } from "@/components/crm/record-picker";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { RosterContext } from "./volunteers-screen";

export type NewPerson = { userId: string } | { contactId: string };

/** Add a ministry member, or (for people who may read People) a person from People. Whoever is already on the team is left out. */
export function AddPeople({ context, exclude, onAdd }: {
  context: RosterContext; exclude: readonly { userId?: string | null; contactId?: string | null }[];
  onAdd: (person: NewPerson, name: string) => Promise<boolean> | boolean;
}) {
  const t = useTranslations("Volunteers");
  // Someone who joined by invitation is not a member and comes back only by invitation.
  const invited = new Set((context.roster.volunteers ?? []).filter((volunteer) => volunteer.invited).map((volunteer) => volunteer.userId));
  const members = Object.entries(context.names.users).filter(([userId]) => !invited.has(userId) && !exclude.some((person) => person.userId === userId)).sort((a, b) => a[1].localeCompare(b[1]));
  return <>
    {context.people && <RecordPicker endpoint={`/api/workspaces/${context.tenantId}/contacts`} toItem={(row) => ({ id: String(row.id), label: String(row.name) })}
      exclude={exclude.flatMap((person) => person.contactId ? [person.contactId] : [])} align="end"
      title={t("teams.addContact")} placeholder={t("teams.searchPeople")} emptyLabel={t("teams.noPeople")}
      trigger={<Button type="button" size="sm" variant="outline" className="max-lg:min-h-11" data-team-contact=""><Contact aria-hidden="true" /><span className="max-lg:hidden">{t("teams.addContact")}</span><span className="lg:hidden">{t("teams.addContactShort")}</span></Button>}
      onSelect={async (item) => (await onAdd({ contactId: item.id }, item.label)) ? null : t("loadFailed")} />}
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button type="button" size="sm" variant="outline" className="max-lg:min-h-11" data-team-add=""><UserPlus aria-hidden="true" /><span className="max-lg:hidden">{t("teams.addPerson")}</span><span className="lg:hidden">{t("teams.addPersonShort")}</span></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-72 w-56 overflow-y-auto">
        <DropdownMenuLabel>{t("teams.addMember")}</DropdownMenuLabel>
        {members.length ? members.map(([userId, name]) => <DropdownMenuItem key={userId} className="min-h-11 lg:min-h-8" onSelect={() => void onAdd({ userId }, name)}>{name}</DropdownMenuItem>)
          : <DropdownMenuItem disabled>{t("teams.noPeople")}</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  </>;
}
