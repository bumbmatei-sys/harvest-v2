"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { builderFields } from "@/components/builder/builder-phone";
import { InitialsCircle } from "@/components/initials-circle";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useRequest } from "@/hooks/use-request";
import { drawerCard, drawerHeading, projectButton } from "@/components/campaigns/drawer-ui";
import { departmentMarks } from "@/components/campaigns/wizard-icons";
import { departmentKeys, invitationInput, type DepartmentKey } from "@/lib/campaign-wizard";
import type { DraftView, InvitationView, WizardForm } from "@/lib/campaign-wizard-form";
import type { SetStep } from "@/components/campaigns/wizard-steps";
import { cn } from "@/lib/utils";

export type WizardPerson = { id: string; name: string; role: string };

/** How many departments the drawer starts with; the rest wait behind "Show more". */
const FIRST = 5;
const chip = "min-h-11 shrink-0 rounded-full px-4 font-semibold";

/** Names, never email addresses: someone invited by address, or without a name, is "Invited". */
export function useShownName() {
  const t = useTranslations("CampaignWizard.teams");
  return (name: string | null | undefined) => (name?.trim() && !name.includes("@") ? name.trim() : t("invitedPerson"));
}

/**
 * The Team drawer: who leads the project, then each department as a switch. One that is on asks for its leader; behind that row are its invitations
 * (leader and team members), each pending, accepted or expired, and how to invite or withdraw. The invitations are their own requests.
 */
export function TeamsStep({ form, set, disabled, draft, people, endpoint, saveNow, onInvitations }: {
  form: WizardForm; set: SetStep; disabled: boolean; draft: DraftView; people: WizardPerson[]; endpoint: string; saveNow: () => Promise<boolean>; onInvitations: (list: InvitationView[]) => void;
}) {
  const t = useTranslations("CampaignWizard"), tt = useTranslations("CampaignWizard.teams"), shownName = useShownName();
  const [opened, setOpened] = useState<DepartmentKey | null>(null), [all, setAll] = useState(false);
  // Chosen once, so turning a switch never moves a row under the finger.
  const [first] = useState(() => {
    const on = departmentKeys.filter((key) => form.leaders.departments.includes(key) || draft.invitations.some((row) => row.department === key && row.state !== "revoked"));
    return new Set([...on, ...departmentKeys.filter((key) => !on.includes(key)).slice(0, Math.max(0, FIRST - on.length))]);
  });
  const owner = people.find((person) => person.id === draft.createdBy);
  const ownerName = owner?.name && !owner.name.includes("@") ? owner.name : tt("owner");
  const shown = departmentKeys.filter((key) => all || first.has(key) || form.leaders.departments.includes(key));
  const include = (department: string, on: boolean) => set("leaders", (current) => ({ ...current, leaders: { departments: on ? [...current.leaders.departments, department] : current.leaders.departments.filter((entry) => entry !== department) } }), 120);
  return <div className="flex flex-col gap-2.5">
    <div className={cn(drawerCard, "flex min-h-18 items-center gap-3 px-3.5 py-2")} data-team-owner="">
      <InitialsCircle name={ownerName} />
      <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{ownerName}</span><span className="block text-sm text-muted-foreground">{tt("leadsProject")}</span></span>
    </div>
    <h3 className={cn(drawerHeading, "mt-2")}>{tt("departments")}</h3>
    {shown.map((department) => {
      const included = form.leaders.departments.includes(department), name = t(`departments.${department}`), mark = departmentMarks[department];
      const leader = draft.invitations.find((row) => row.department === department && row.role === "leader" && row.state !== "revoked");
      return <section key={department} aria-labelledby={`department-${department}`} className={drawerCard} data-department={department}>
        <div className="flex min-h-15 items-center gap-3 px-3.5">
          <AppTile app={{ icon: mark.icon, tone: mark.tone }} className="size-10" />
          <h4 id={`department-${department}`} className="min-w-0 flex-1 text-[15px] font-semibold">{name}</h4>
          <Switch checked={included} disabled={disabled} aria-label={tt("include", { name })} onCheckedChange={(next) => include(department, next)} />
        </div>
        {included && <div className="ms-[4.25rem] me-3.5 flex min-h-13 items-center gap-2.5 border-t py-1.5">
          {leader ? <>
            <InitialsCircle name={shownName(leader.label)} className="size-8" />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{shownName(leader.label)}</span>
              {leader.state !== "accepted" && <span className="block text-xs text-muted-foreground">{tt(`state.${leader.state}`)}</span>}</span>
            <Button type="button" variant="secondary" data-round="" className={chip} aria-label={tt("changeLeader", { name })} onClick={() => setOpened(department)}>{t("page.change")}</Button>
          </> : <Button type="button" variant="link" data-round="" className="min-h-11 gap-2.5 px-0 font-semibold text-[var(--hv-blue)] dark:text-[color-mix(in_srgb,var(--hv-blue)_55%,var(--foreground))]" aria-label={tt("chooseLeaderFor", { name })} onClick={() => setOpened(department)}><Plus aria-hidden="true" />{tt("chooseLeader")}</Button>}
        </div>}
      </section>;
    })}
    {shown.length < departmentKeys.length && <Button type="button" variant="link" data-round="" className="min-h-11 self-center font-semibold text-[var(--hv-blue)] dark:text-[color-mix(in_srgb,var(--hv-blue)_55%,var(--foreground))]" onClick={() => setAll(true)}>{tt("showMore", { count: departmentKeys.length - shown.length })}</Button>}
    <PhoneSheet open={opened !== null} onOpenChange={(open) => { if (!open) setOpened(null); }}>
      {opened && <DepartmentPeople department={opened} disabled={disabled} draft={draft} people={people} endpoint={endpoint} saveNow={saveNow} onClose={() => setOpened(null)} onInvitations={onInvitations} />}
    </PhoneSheet>
  </div>;
}

function DepartmentPeople({ department, disabled, people, draft, endpoint, saveNow, onClose, onInvitations }: {
  department: DepartmentKey; disabled: boolean; people: WizardPerson[]; draft: DraftView; endpoint: string; saveNow: () => Promise<boolean>; onClose: () => void; onInvitations: (list: InvitationView[]) => void;
}) {
  const t = useTranslations("CampaignWizard"), tt = useTranslations("CampaignWizard.teams"), common = useTranslations("ComponentsAppShell"), format = useFormatter(), request = useRequest(), shownName = useShownName();
  const rows = draft.invitations.filter((row) => row.department === department && row.state !== "revoked");
  const hasLeader = rows.some((row) => row.role === "leader" && (row.state === "pending" || row.state === "accepted"));
  const [role, setRole] = useState<"leader" | "member">(hasLeader ? "member" : "leader"), [userId, setUserId] = useState(""), [email, setEmail] = useState("");
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [withdrawing, setWithdrawing] = useState<string | null>(null);
  // Members who can be placed and are not already invited to or placed in this department.
  const taken = new Set(rows.filter((row) => (row.state === "pending" || row.state === "accepted") && row.userId).map((row) => row.userId));
  const eligible = people.filter((person) => ["owner", "admin", "member"].includes(person.role) && !taken.has(person.id));
  async function withdraw(invitation: InvitationView) {
    setWithdrawing(invitation.id); setError("");
    const result = await request<{ invitations: InvitationView[] }>(`${endpoint}/invitations/${invitation.id}/revoke`, { method: "POST", body: {} });
    setWithdrawing(null);
    if (result.ok) onInvitations(result.data.invitations); else setError(result.error);
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (userId && email.trim()) { setError(tt("oneTarget")); return; }
    if (!userId && !email.trim()) { setError(tt("needTarget")); return; }
    const body = invitationInput.safeParse({ department, role, ...(userId ? { userId } : { email }) });
    if (!body.success) { setError(tt("invalidEmail")); return; }
    setBusy(true); setError("");
    // The department must be saved on the draft before it can receive an invitation.
    await saveNow();
    const result = await request<{ invitations: InvitationView[] }>(`${endpoint}/invitations`, { method: "POST", body: body.data });
    setBusy(false);
    if (!result.ok) { setError(result.status === 409 ? tt("exists") : result.status === 400 ? tt("invalidTarget") : result.error); return; }
    onInvitations(result.data.invitations); setUserId(""); setEmail(""); setRole("member");
  }
  return <PhoneSheetContent fit title={t(`departments.${department}`)} closeLabel={common("phoneBack")} className="max-h-[94dvh] overflow-y-auto" data-department-people={department}>
    <div className={cn("flex shrink-0 flex-col gap-4 pt-1", builderFields)}>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      {rows.length > 0 && <ul className={drawerCard}>{rows.map((row) => <li key={row.id} className="flex min-h-15 flex-wrap items-center gap-2.5 px-3.5 py-2 not-first:border-t" data-invitation={row.state}>
        <InitialsCircle name={shownName(row.label)} className="size-8" />
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{shownName(row.label)}</span>
          <span className="block text-xs text-muted-foreground">{tt(row.role === "leader" ? "roleLeader" : "roleMember")}</span>
          <span className="block text-xs text-muted-foreground">{row.state === "pending" ? tt("pendingUntil", { date: format.dateTime(new Date(row.expiresAt), { dateStyle: "medium", timeZone: "UTC" }) }) : tt(`state.${row.state}`)}</span></span>
        {(row.state === "pending" || row.state === "expired") && <Button type="button" variant="secondary" data-round="" className={chip} disabled={disabled || withdrawing === row.id} aria-label={tt("withdrawLabel", { name: shownName(row.label) })} onClick={() => void withdraw(row)}>{tt("withdraw")}</Button>}
      </li>)}</ul>}
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field><FieldLabel htmlFor="invite-role">{tt("role")}</FieldLabel>
          <NativeSelect id="invite-role" value={role} onChange={(event) => setRole(event.target.value as "leader" | "member")}>
            <option value="leader">{tt("roleLeader")}</option><option value="member">{tt("roleMember")}</option></NativeSelect></Field>
        <Field><FieldLabel htmlFor="invite-member">{tt("member")}</FieldLabel>
          <NativeSelect id="invite-member" value={userId} onChange={(event) => { setUserId(event.target.value); if (event.target.value) setEmail(""); }}>
            <option value="">{tt("pickMember")}</option>{eligible.map((person) => <option key={person.id} value={person.id}>{person.name && !person.name.includes("@") ? person.name : tt("namelessMember")}</option>)}</NativeSelect></Field>
        <Field><FieldLabel htmlFor="invite-email">{tt("email")}</FieldLabel>
          <Input id="invite-email" type="email" autoComplete="off" value={email} maxLength={254} onChange={(event) => { setEmail(event.target.value); if (event.target.value) setUserId(""); }} /></Field>
        <p className="px-1 text-sm text-muted-foreground">{tt("recorded")}</p>
        <Button type="submit" variant="secondary" data-round="" className="min-h-12 rounded-full font-semibold" disabled={disabled || busy}>{busy && <Spinner decorative size="sm" />}{tt("send")}</Button>
      </form>
      <Button type="button" data-round="" className={projectButton} onClick={onClose} data-accent-action="">{t("page.done")}</Button>
    </div>
  </PhoneSheetContent>;
}
