/** Derived from Shadcn UI Kit item dashboard-modal17 (premium), registry file modal-dialogs/21, registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): a dialog with a search InputGroup over a divided list of people (avatar, name) with a control at the end of each row and a "Nobody matches" line. Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { SearchIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { phoneFormDialog } from "@/lib/phone-form";
import { activeVolunteers, volunteerName, type RosterSlot } from "@/lib/volunteer-roster-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { PersonRow } from "./people";
import type { RosterContext } from "./volunteers-screen";

type Candidate = { key: string; name: string | null; body: { userId: string } | { volunteerId: string }; assigned: boolean };

/**
 * Staff assign people to one shift: the ministry's members, and the team's CRM volunteers (people without an account). Each row is assigned at once;
 * the server's unavailable and double-booked warnings come back as a notice, and a full shift is refused.
 */
export function AssignDialog({ context, slot, onClose }: { context: RosterContext; slot: RosterSlot | null; onClose: () => void }) {
  const t = useTranslations("Volunteers");
  const [query, setQuery] = useState(""), [busy, setBusy] = useState<string | null>(null);
  const { roster, names, today } = context;
  const candidates = useMemo<Candidate[]>(() => {
    if (!slot) return [];
    const on = roster.assignments.filter((assignment) => assignment.slotId === slot.id);
    // Invited people are offered only for their own team.
    const invited = new Set((roster.volunteers ?? []).filter((volunteer) => volunteer.invited).map((volunteer) => volunteer.userId));
    const team = new Set(activeVolunteers(roster.volunteers ?? [], slot.roleId, today).filter((volunteer) => volunteer.invited).map((volunteer) => volunteer.userId));
    const members = Object.entries(names.users).filter(([userId]) => !invited.has(userId) || team.has(userId)).map(([userId, name]) => ({ key: `user:${userId}`, name, body: { userId }, assigned: on.some((assignment) => assignment.userId === userId) }));
    const crm = activeVolunteers(roster.volunteers ?? [], slot.roleId, today).filter((volunteer) => volunteer.contactId)
      .map((volunteer) => ({ key: `volunteer:${volunteer.id}`, name: volunteerName(volunteer, names), body: { volunteerId: volunteer.id }, assigned: on.some((assignment) => assignment.volunteerId === volunteer.id) }));
    return [...members.sort((a, b) => a.name.localeCompare(b.name)), ...crm];
  }, [slot, roster, names, today]);
  const needle = query.trim().toLowerCase();
  const shown = candidates.filter((candidate) => !needle || (candidate.name ?? t("volunteer")).toLowerCase().includes(needle));

  return <Dialog open={slot !== null} onOpenChange={(open) => { if (!open) { setQuery(""); onClose(); } }}>
    <DialogContent data-phone-form className={cn("max-h-[90dvh] overflow-y-auto sm:max-w-lg", phoneFormDialog)} data-assign-dialog="">
      <DialogHeader><DialogTitle>{t("assign.title")}</DialogTitle></DialogHeader>
      <InputGroup className="max-lg:min-h-11"><InputGroupAddon><SearchIcon aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput aria-label={t("assign.search")} placeholder={t("assign.search")} value={query} onChange={(event) => setQuery(event.target.value)} className="max-lg:min-h-11" /></InputGroup>
      <div className="flex min-w-0 flex-col divide-y">
        {shown.map((candidate) => <PersonRow key={candidate.key} name={candidate.name}>
          {candidate.assigned ? <Badge variant="secondary">{t("assign.on")}</Badge>
            : <Button type="button" size="sm" variant="outline" className="max-lg:min-h-11" disabled={busy !== null || !slot || slot.filled >= slot.needed}
              aria-label={t("assign.add", { name: candidate.name ?? t("volunteer") })}
              onClick={async () => { if (!slot) return; setBusy(candidate.key); await context.act({ action: "assign", slotId: slot.id, ...candidate.body }); setBusy(null); }}>{t("assign.button")}</Button>}
        </PersonRow>)}
        {shown.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{t("assign.empty")}</p>}
      </div>
      <DialogFooter><Button type="button" className="min-h-11 lg:min-h-9" onClick={onClose}>{t("assign.done")}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
