/** Harvest-owned composition of the shared builder header, phone drawer, avatar, switch and button: a project's team (drawings screens-1 `team`, `add`, `person`). Adding, leading and removing are the project's own team action; email invitations are the Volunteers invitations. No new kit code. */
"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, ChevronRight, Copy, Ellipsis, Mail, Plus, Search } from "lucide-react";
import { builderFields, builderMainButton, BuilderHeader } from "@/components/builder/builder-phone";
import { openProjectTab } from "@/components/campaigns/project-tabs";
import { EmptyState } from "@/components/empty-state";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRequest } from "@/hooks/use-request";
import { departmentKeys } from "@/lib/campaign-wizard";
import { sectionAccent, sectionAccentClasses } from "@/lib/navigation";
import { nameInitials, seriesIndex } from "@/lib/personal-home";
import { SERVING_INVITATION_LIVE_DELIVERY } from "@/lib/serving-delivery";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

export type TeamTask = { id: string; title: string; status: "todo" | "in_progress" | "done"; /** "May 1", worded by the server. */ due: string | null };
export type TeamGroup = { key: string; /** The team's id, for an email invitation; absent for who may not change the team. */ roleId: string | null; placements: { userId: string; name: string; leader: boolean }[] };
export type TeamInvite = { id: string; source: "project" | "serving"; who: string; team: string; /** "yesterday", worded by the server. */ when: string; canResend: boolean };
export type ProjectTeamProps = {
  tenantId: string; campaignId: string; projectName: string; manage: boolean; canInvite: boolean; groups: TeamGroup[]; candidates: { userId: string; name: string; role: string }[]; /** An email invitation list could not be read. */ invitesFailed: boolean;
  tasks: Record<string, TeamTask[]>; invitations: TeamInvite[]; volunteersHref: string | null; ministersHref: string | null; /** Where an invited person finds an invitation; no email is sent yet, so the leader shares it. */ servingUrl: string;
};

const card = "overflow-hidden rounded-2xl border bg-card shadow-soft";
/** A line between rows, stopping short of the card's edges. */
const line = "relative not-last:after:absolute not-last:after:inset-x-4 not-last:after:bottom-0 not-last:after:h-px not-last:after:bg-[var(--hv-row-line)] not-last:after:content-['']";
const rowClass = cn("flex min-h-16 w-full items-center gap-3 px-4 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50", line);
const addClass = cn("flex min-h-14 w-full items-center gap-3 px-4 text-start text-sm font-semibold text-[color-mix(in_srgb,var(--hv-blue)_85%,var(--foreground))] outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 dark:text-[color-mix(in_srgb,var(--hv-blue)_55%,var(--foreground))]", line);
/** The add rows' icon stands where the circles stand, so the words line up with the names. */
const addIcon = "flex size-10 shrink-0 items-center justify-center";

/** A person's initials on one of the shared soft accents, the same one for a name every time. */
function Circle({ name }: { name: string }) {
  const tone = sectionAccentClasses[sectionAccent(seriesIndex(name))];
  return <Avatar aria-hidden="true" className="size-10"><AvatarFallback className={cn("text-sm font-semibold", tone.soft, tone.icon)}>{nameInitials(name)}</AvatarFallback></Avatar>;
}
const dark = "bg-foreground text-background hover:bg-foreground/90";

export function ProjectTeam(props: ProjectTeamProps) {
  const { groups, invitations, invitesFailed, manage, projectName, volunteersHref, ministersHref } = props;
  const t = useTranslations("CampaignProject"), departmentNames = useTranslations("CampaignWizard.departments"), common = useTranslations("ComponentsAppShell"), directories = useTranslations("Directories"), router = useRouter();
  const desktop = useMediaQuery("(min-width: 1024px)"), shown = useSearchParams().get("tab") === "team";
  const [adding, setAdding] = useState<string | null>(null), [person, setPerson] = useState<{ team: string; userId: string } | null>(null), [invite, setInvite] = useState<TeamInvite | null>(null), [menu, setMenu] = useState(false);
  const name = (team: string) => departmentNames(team as "volunteers");
  const first = groups[0]?.key ?? "volunteers";
  const group = groups.find((item) => item.key === person?.team), opened = group?.placements.find((item) => item.userId === person?.userId);
  const hasMenu = Boolean(volunteersHref || ministersHref);
  // On a phone the open team is its own full screen, with a way back to the project.
  const full = shown && !desktop;
  const nobody = groups.length === 0 && invitations.length === 0;
  const addSomeone = (className: string) => <Button type="button" data-round="" className={className} onClick={() => setAdding(first)} data-team-add=""><Plus aria-hidden="true" />{t("addSomeone")}</Button>;

  return <div className={cn(full && "fixed inset-0 z-30 overflow-y-auto bg-background px-4 pb-28")} data-phone-fullscreen={full ? "" : undefined} data-project-team="">
    {/* The header pulls itself up by the screen's top padding: this gives it that room, so it sits at the very top. */}
    {full && <div aria-hidden="true" className="h-4" />}
    {full && <BuilderHeader title={t("tabs.team")} status={<span className="truncate">{projectName}</span>} onBack={() => openProjectTab("overview")}
      menu={hasMenu ? <PhoneRoundButton label={t("teamMenu")} onClick={() => setMenu(true)} data-team-menu=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton> : undefined} />}
    <div className={cn("mx-auto flex w-full max-w-3xl flex-col gap-4 pt-1", full && "pt-3")}>
      {!full && <div className="flex items-center justify-between gap-3"><h2 className="text-base font-semibold">{t("teamTitle")}</h2>
        <div className="flex items-center gap-2">{ministersHref && <Button asChild variant="outline" size="sm"><Link href={ministersHref} prefetch={false}>{directories("findMinisters")}</Link></Button>}
          {volunteersHref && <Button asChild variant="outline" size="sm"><Link href={volunteersHref}>{t("openVolunteers")}</Link></Button>}
          {manage && addSomeone("h-9 rounded-full px-4 text-sm font-semibold")}</div></div>}
      {nobody && <EmptyState illustration="emptyPeople" title={t("noTeam")} action={manage && full ? addSomeone("min-h-11 rounded-full px-6 font-semibold") : undefined} />}
      {invitesFailed && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center justify-between gap-2"><span>{t("invitesFailed")}</span>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => router.refresh()}>{t("tryAgain")}</Button></AlertDescription></Alert>}
      {groups.map((item) => <section key={item.key} aria-label={name(item.key)} className="flex flex-col gap-2" data-team-group={name(item.key)}>
        <div className="flex justify-between px-1 text-sm text-muted-foreground"><h3 className="font-medium">{name(item.key)}</h3><span>{t("teamCount", { count: item.placements.length })}</span></div>
        <div className={card}>
          {item.placements.map((who) => <button key={who.userId} type="button" className={rowClass} data-team-member={who.name || t("aMember")} onClick={() => setPerson({ team: item.key, userId: who.userId })}>
            <Circle name={who.name || t("aMember")} />
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{who.name || t("aMember")}</span>
            {who.leader ? <Badge className={cn(sectionAccentClasses.blue.soft, sectionAccentClasses.blue.icon)}>{t("leader")}</Badge> : <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />}
          </button>)}
          {manage && <button type="button" className={addClass} onClick={() => setAdding(item.key)} data-team-add-to=""><span className={addIcon}><Plus aria-hidden="true" className="size-5" /></span>{t("addSomeone")}</button>}
        </div>
      </section>)}
      {invitations.length > 0 && <section aria-label={t("invited")} className="flex flex-col gap-2" data-team-invited="">
        <h3 className="px-1 text-sm font-medium text-muted-foreground">{t("invited")}</h3>
        <div className={card}>{invitations.map((item) => <div key={item.id} className={cn("flex min-h-16 items-center gap-3 ps-4 pe-1", line)} data-team-invitation={item.who}>
          <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", sectionAccentClasses.violet.soft, sectionAccentClasses.violet.icon)}><Mail aria-hidden="true" className="size-5" /></span>
          <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{item.who}</span>
            <span className="flex text-xs text-muted-foreground"><span className="truncate">{name(item.team)}</span><span className="shrink-0 whitespace-pre">{t("invitedWhen", { when: item.when })}</span></span></span>
          <button type="button" aria-label={t("inviteActions", { who: item.who })} onClick={() => setInvite(item)} className="flex size-11 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Ellipsis aria-hidden="true" className="size-5" /></button>
        </div>)}</div>
      </section>}
    </div>
    {full && manage && !nobody && <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--hv-row-line)] bg-background px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))]">{addSomeone(builderMainButton)}</div>}

    <PhoneSheet open={menu} onOpenChange={setMenu}>
      {menu && <PhoneSheetContent fit title={t("tabs.team")} closeLabel={common("phoneBack")}>
        {ministersHref && <Link href={ministersHref} prefetch={false} className={phoneSheetOption}>{directories("findMinisters")}</Link>}
        {volunteersHref && <Link href={volunteersHref} className={phoneSheetOption}>{t("openVolunteers")}</Link>}
      </PhoneSheetContent>}
    </PhoneSheet>
    <PhoneSheet open={adding !== null} onOpenChange={(open) => { if (!open) setAdding(null); }}>
      {adding !== null && <AddSomeone {...props} initial={adding} onDone={() => setAdding(null)} />}
    </PhoneSheet>
    <PhoneSheet open={Boolean(opened)} onOpenChange={(open) => { if (!open) setPerson(null); }}>
      {opened && group && <Person key={`${group.key}:${opened.userId}`} {...props} team={group.key} person={opened} onDone={() => setPerson(null)} />}
    </PhoneSheet>
    <PhoneSheet open={Boolean(invite)} onOpenChange={(open) => { if (!open) setInvite(null); }}>
      {invite && <Invitation {...props} invite={invite} onDone={() => setInvite(null)} />}
    </PhoneSheet>
  </div>;
}

/** The project's own team action, then the page reads itself again. */
function useTeamChange(tenantId: string, campaignId: string) {
  const request = useRequest(), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function send(path: string, body: object, method: "POST" | "PUT" = "POST") {
    setBusy(true); setError("");
    const result = await request(path, { method, body });
    setBusy(false);
    if (!result.ok) { setError(result.error); return false; }
    router.refresh();
    return true;
  }
  return { busy, error, send, change: (body: object) => send(`/api/workspaces/${tenantId}/campaigns/${campaignId}/team`, body) };
}
const problem = (error: string) => error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>;

/** The project's teams first, then its other areas: the first person added to one makes its team. */
function TeamSelect({ groups, value, onChange }: { groups: TeamGroup[]; value: string; onChange: (team: string) => void }) {
  const t = useTranslations("CampaignProject"), departmentNames = useTranslations("CampaignWizard.departments");
  const here = groups.map((item) => item.key), others = departmentKeys.filter((key) => !here.includes(key));
  return <Label className="flex flex-col items-stretch gap-2 [&>div]:w-full">{t("role")}<NativeSelect value={value} onChange={(event) => onChange(event.target.value)}>
    {[...here, ...others].map((key) => <NativeSelectOption key={key} value={key}>{departmentNames(key as "volunteers")}</NativeSelectOption>)}
  </NativeSelect></Label>;
}

function AddSomeone({ tenantId, campaignId, groups, candidates, canInvite, initial, onDone }: ProjectTeamProps & { initial: string; onDone: () => void }) {
  const t = useTranslations("CampaignProject"), common = useTranslations("ComponentsAppShell"), departmentNames = useTranslations("CampaignWizard.departments");
  const { busy, error, change, send } = useTeamChange(tenantId, campaignId);
  const [team, setTeam] = useState(initial), [search, setSearch] = useState(""), [email, setEmail] = useState<string | null>(null);
  const group = groups.find((item) => item.key === team), name = departmentNames(team as "volunteers");
  const wanted = search.trim().toLocaleLowerCase();
  const free = candidates.filter((who) => !group?.placements.some((on) => on.userId === who.userId) && (!wanted || who.name.toLocaleLowerCase().includes(wanted))).slice(0, 50);
  // A project with no team yet is invited into its volunteers, the team a first invitation makes.
  const invitable = canInvite && (group?.roleId || (groups.length === 0 && team === "volunteers"));
  async function invite(event: React.FormEvent) {
    event.preventDefault();
    const to = group?.roleId ? { roleId: group.roleId } : { newTeam: { projectId: campaignId, name } };
    if (await send(`/api/workspaces/${tenantId}/volunteers/invitations`, { ...to, email: email!.trim() })) { notify.success(t(SERVING_INVITATION_LIVE_DELIVERY ? "inviteSent" : "inviteSaved")); setEmail(null); onDone(); }
  }
  return <PhoneSheetContent fit title={t("addSomeone")} closeLabel={common("phoneBack")} className="max-h-[94dvh] overflow-y-auto" data-team-add-drawer="">
    <div className={cn("flex flex-col gap-3 pt-1", builderFields)}>
      <div className="relative"><Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input aria-label={t("searchPeople")} placeholder={t("searchPeople")} value={search} onChange={(event) => setSearch(event.target.value)} className="ps-9!" /></div>
      <TeamSelect groups={groups} value={team} onChange={setTeam} />
      {problem(error)}
      <div className="overflow-hidden rounded-2xl bg-[var(--hv-field)]">
        {free.map((who) => <button key={who.userId} type="button" className={rowClass} disabled={busy} data-team-candidate={who.name} aria-label={t("addNamed", { name: who.name || t("aMember") })}
          onClick={() => void change({ action: "add", department: team, userId: who.userId, teamName: name })}>
          <Circle name={who.name || t("aMember")} />
          <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{who.name || t("aMember")}</span>
            <span className="block text-xs text-muted-foreground">{t(`roles.${who.role as "member"}`)}</span></span>
          <span aria-hidden="true" className="text-sm font-medium text-muted-foreground">{t("add")}</span>
        </button>)}
        {invitable && (email === null ? <button type="button" className={addClass} onClick={() => setEmail("")} data-team-invite=""><span className={addIcon}><Mail aria-hidden="true" className="size-5" /></span>{t("inviteByEmail")}</button>
          : <form onSubmit={(event) => void invite(event)} className="flex gap-2 border-t border-[var(--hv-row-line)] p-3">
            <Input type="email" required aria-label={t("email")} placeholder={t("email")} value={email} onChange={(event) => setEmail(event.target.value)} autoFocus />
            <Button type="submit" className="h-12 shrink-0 rounded-[14px] px-4" disabled={busy}>{t("sendInvite")}</Button>
          </form>)}
      </div>
      <Button type="button" className={cn(builderMainButton, dark)} onClick={onDone}>{t("done")}</Button>
    </div>
  </PhoneSheetContent>;
}

function Person({ tenantId, campaignId, manage, groups, tasks, team, person, onDone }: ProjectTeamProps & { team: string; person: TeamGroup["placements"][number]; onDone: () => void }) {
  const t = useTranslations("CampaignProject"), common = useTranslations("ComponentsAppShell"), departmentNames = useTranslations("CampaignWizard.departments");
  const { busy, error, change } = useTeamChange(tenantId, campaignId);
  const [to, setTo] = useState(team), [leader, setLeader] = useState(person.leader);
  const who = { userId: person.userId, department: team }, name = person.name || t("aMember"), own = tasks[person.userId] ?? [];
  async function done() {
    if (to !== team) {
      if (!(await change({ action: "move", ...who, to, leader, teamName: departmentNames(to as "volunteers") }))) return;
    } else if (leader !== person.leader && !(await change({ action: "setLeader", ...who, leader }))) return;
    onDone();
  }
  return <PhoneSheetContent fit title={name} closeLabel={common("phoneBack")} className="max-h-[94dvh] overflow-y-auto" data-team-person="" dirty={to !== team || leader !== person.leader}>
    <div className={cn("flex flex-col gap-4 pt-1", builderFields)}>
      {problem(error)}
      {manage && <><TeamSelect groups={groups} value={to} onChange={setTo} />
        <Label className="flex min-h-11 items-center justify-between gap-3 text-[15px]">{t("leadsTeam")}<Switch checked={leader} onCheckedChange={setLeader} disabled={busy} /></Label></>}
      <section aria-label={t("assignedTasks")} className="flex flex-col gap-2">
        <h3 className="text-sm font-medium text-muted-foreground">{t("assignedTasks")}</h3>
        {own.length ? <ul className="overflow-hidden rounded-2xl bg-[var(--hv-field)]">{own.map((task) => <li key={task.id} className={line}>
          <button type="button" className={rowClass} onClick={() => { onDone(); openProjectTab("tasks"); }}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--hv-tile-green)] text-[var(--hv-tile-fg)]"><Check aria-hidden="true" className="size-5" /></span>
            <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{task.title}</span>
              <span className="block text-xs text-muted-foreground">{task.status === "done" ? t("taskDone") : task.due ? t("dueLine", { date: task.due }) : t(task.status === "todo" ? "taskOpen" : "taskProgress")}</span></span>
            <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
          </button></li>)}</ul> : <p className="text-sm text-muted-foreground">{t("noAssigned")}</p>}
      </section>
      {manage && <><Button type="button" variant="secondary" data-round="" className="min-h-12 rounded-full font-semibold text-destructive" disabled={busy} onClick={() => void change({ action: "remove", ...who }).then((ok) => { if (ok) onDone(); })}>{t("removeFromTeam")}</Button>
        <Button type="button" className={cn(builderMainButton, dark)} disabled={busy} onClick={() => void done()}>{t("done")}</Button></>}
    </div>
  </PhoneSheetContent>;
}

function Invitation({ tenantId, campaignId, servingUrl, invite, onDone }: ProjectTeamProps & { invite: TeamInvite; onDone: () => void }) {
  const t = useTranslations("CampaignProject"), common = useTranslations("ComponentsAppShell");
  const { busy, error, change, send } = useTeamChange(tenantId, campaignId);
  // An invitation made by the project wizard and one made in Volunteers are each changed where they live.
  const act = (action: "resend" | "cancel") => (invite.source === "project" ? change({ action, invitationId: invite.id })
    : send(`/api/workspaces/${tenantId}/volunteers/invitations`, { action: action === "cancel" ? "withdraw" : "resend", id: invite.id }, "PUT"))
    .then((ok) => { if (ok) { if (action === "resend") notify.success(t("inviteSent")); onDone(); } });
  async function copy() {
    try { await navigator.clipboard.writeText(servingUrl); notify.success(t("linkCopied")); } catch { notify.error(t("copyFailed")); }
    onDone();
  }
  return <PhoneSheetContent fit title={invite.who} closeLabel={common("phoneBack")} data-team-invite-drawer="">
    {problem(error)}
    {!SERVING_INVITATION_LIVE_DELIVERY && invite.source === "serving" && <button type="button" className={phoneSheetOption} onClick={() => void copy()}><Copy aria-hidden="true" />{t("copyLink")}</button>}
    {SERVING_INVITATION_LIVE_DELIVERY && invite.canResend && <button type="button" className={phoneSheetOption} disabled={busy} onClick={() => void act("resend")}><Mail aria-hidden="true" />{t("sendAgain")}</button>}
    <button type="button" className={cn(phoneSheetOption, "text-destructive")} disabled={busy} onClick={() => void act("cancel")}>{t("cancelInvite")}</button>
  </PhoneSheetContent>;
}
