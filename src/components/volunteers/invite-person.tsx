/** Harvest-owned composition, no kit code of its own: the shared quick sheet, Field, Input and NativeSelect around the existing serving invitation. */
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { CopyButton } from "@/components/copy-button";
import { QuickField, QuickSheet } from "@/components/quick-create/quick-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useRequest } from "@/hooks/use-request";
import { SERVING_INVITATION_LIVE_DELIVERY } from "@/lib/serving-delivery";
import type { ServingChoices } from "@/lib/serving-teams";

const NEW = "new";

/**
 * A person's "Invite to serve" and "Add to a project": choose the team (for a project, the project first) and send the usual serving invitation with
 * their email filled in, or asked for when People has none. They join the team only when they accept.
 */
export function InvitePerson({ tenantId, contactId, inquiryId, person, email = "", link, pickProject, initialProject, onClose }: {
  tenantId: string; contactId?: string; /** A minister who accepted: invited by account, with no address shown. */ inquiryId?: string; person: string; email?: string; /** Chosen already, after creating it. */ initialProject?: string; /** Where the invited person finds it. */ link: string; pickProject: boolean; onClose: () => void;
}) {
  const t = useTranslations("Volunteers.invite"), n = useTranslations("NextStep.serve"), actions = useTranslations("NextStep.actions"), request = useRequest(), format = useFormatter();
  const [choices, setChoices] = useState<ServingChoices | null>(null), [project, setProject] = useState(initialProject ?? ""), [team, setTeam] = useState(""), [teamName, setTeamName] = useState(n("firstTeam"));
  const [address, setAddress] = useState(email), [busy, setBusy] = useState(false), [error, setError] = useState(""), [sent, setSent] = useState(false);
  useEffect(() => {
    let live = true;
    void request<ServingChoices>(`/api/workspaces/${tenantId}/volunteers/invitations`, { method: "GET" }).then((result) => {
      if (!live) return;
      if (result.ok) setChoices(result.data); else { setChoices({ teams: [], projects: [] }); setError(result.error); }
    });
    return () => { live = false; };
  }, [request, tenantId]);
  const projects = choices?.projects ?? [];
  const chosenProject = project || (projects[0]?.id ?? NEW);
  const offered = (choices?.teams ?? []).filter((row) => !pickProject || row.projectId === chosenProject);
  const chosenTeam = offered.some((row) => row.roleId === team) ? team : offered[0]?.roleId ?? "";
  const starting = pickProject && chosenProject === NEW;
  const first = pickProject && !starting && choices !== null && !offered.length;

  async function send() {
    if (sent) return onClose();
    if (!inquiryId && !/^\S+@\S+\.\S+$/.test(address.trim())) return setError(t("badEmail"));
    setBusy(true); setError("");
    const to = first ? { newTeam: { projectId: chosenProject, name: teamName.trim() } } : { roleId: chosenTeam };
    const result = await request(`/api/workspaces/${tenantId}/volunteers/invitations`, { method: "POST", body: { ...to, ...(inquiryId ? { inquiryId } : { email: address.trim() }), slotIds: [] } });
    setBusy(false);
    if (!result.ok) return setError(result.details?.againFrom ? t("againFrom", { date: format.dateTime(new Date(String(result.details.againFrom)), { day: "numeric", month: "short", timeZone: "UTC" }) }) : result.error);
    setSent(true);
  }

  return <QuickSheet fit formId="serve" title={actions(inquiryId ? "inviteToTeam" : pickProject ? "addToProject" : "inviteToServe")} context={person} busy={busy} busyLabel={t("open")} error={error} onClose={onClose}
    submitLabel={sent ? t("done") : t(SERVING_INVITATION_LIVE_DELIVERY ? "send" : "open")} submitDisabled={!sent && (starting || (first ? !teamName.trim() : !chosenTeam))} onSubmit={() => void send()}>
    {sent ? <div className="space-y-3" data-invite-shared="">
      <p className="text-sm">{t("invited")}</p>
      {!SERVING_INVITATION_LIVE_DELIVERY && <><p className="text-sm text-muted-foreground">{t("shareNote")}</p>
        <div className="flex items-center gap-2"><Input readOnly aria-label={t("link")} value={link} onFocus={(event) => event.currentTarget.select()} /><CopyButton value={link} label={t("copyLink")} /></div></>}
    </div> : <>
      {pickProject && choices && projects.length > 0 && <QuickField id="serve-project" label={n("project")}><NativeSelect id="serve-project" className="w-full" value={chosenProject} onChange={(event) => setProject(event.target.value)}>
        <NativeSelectOption value={NEW}>{n("newProject")}</NativeSelectOption>{projects.map((row) => <NativeSelectOption key={row.id} value={row.id}>{row.name}</NativeSelectOption>)}
      </NativeSelect></QuickField>}
      {starting ? <Button asChild variant="outline" className="min-h-11"><Link href={`/workspaces/${tenantId}/campaigns/new?person=${contactId}`} prefetch={false}>{n("newProject")}</Link></Button> : <>
        {offered.length > 0 && <QuickField id="serve-team" label={n("team")}><NativeSelect id="serve-team" className="w-full" value={chosenTeam} onChange={(event) => setTeam(event.target.value)}>
          {offered.map((row) => <NativeSelectOption key={row.roleId} value={row.roleId}>{!pickProject && row.project ? n("projectTeam", { project: row.project, team: row.name }) : row.name}</NativeSelectOption>)}
        </NativeSelect></QuickField>}
        {first && <QuickField id="serve-first-team" label={n("team")}><Input id="serve-first-team" maxLength={120} value={teamName} onChange={(event) => setTeamName(event.target.value)} /></QuickField>}
        {!pickProject && choices && !offered.length && <Button asChild variant="outline" className="min-h-11"><Link href={`/workspaces/${tenantId}/volunteers?tab=teams`} prefetch={false}>{n("noTeams")}</Link></Button>}
        {!inquiryId && <QuickField id="serve-email" label={t("email")}><Input id="serve-email" name="email" type="email" inputMode="email" autoComplete="off" maxLength={254} required value={address} onChange={(event) => setAddress(event.target.value)} /></QuickField>}
      </>}
    </>}
  </QuickSheet>;
}
