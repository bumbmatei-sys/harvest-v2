import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Info, ArrowLeft, QrCode } from "lucide-react";
import { getDb } from "@/db/client";
import { isHomePinned } from "@/server/home-pins";
import { getCampaign } from "@/server/campaigns";
import { pageSession } from "@/server/page-session";
import { noteRecentOpen } from "@/server/recent-open";
import { getWorkspace } from "@/server/workspaces";
import { getCampaignReport } from "@/server/campaign-report";
import { CampaignReport } from "@/components/campaigns/campaign-report";
import type { NextStepAction } from "@/lib/next-step";
import { eventsEnabled } from "@/server/events-mode";
import { AccessError, can } from "@/server/permissions";
import { getChecklist } from "@/server/campaign-checklist";
import { getCampaignOverview } from "@/server/campaign-overview";
import { CampaignDashboard } from "@/components/campaigns/campaign-dashboard";
import { CampaignCharts } from "@/components/campaigns/campaign-charts";
import { campaignSummary } from "@/server/dashboard-data";
import { CampaignFollowUp } from "@/components/campaigns/campaign-follow-up";
import { CampaignEvents } from "@/components/campaigns/campaign-events";
import { campaignEventCandidates, listCampaignEvents } from "@/server/campaign-events";
import { serverNow } from "@/server/event-page";
import { campaignFollowUpCounts, campaignFollowUpTeam } from "@/server/follow-up-cases";
import { listAssignableMembers } from "@/server/follow-up-members";
import { campaignFundraising, fundraisingEnabled } from "@/server/fundraising";
import { CampaignFundraisingCard } from "@/components/fundraising/campaign-fundraising-card";
import { LinkedRecords } from "@/components/campaigns/linked-records";
import { CampaignCover } from "@/components/campaigns/campaign-cover";
import { CampaignChecklist } from "@/components/campaigns/campaign-checklist";
import { CampaignStatusAction } from "@/components/campaigns/campaign-status-action";
import { CampaignBoards } from "@/components/campaigns/campaign-boards";
import { CampaignBudget } from "@/components/campaigns/campaign-budget";
import { ProjectSummaryCard } from "@/components/campaigns/project-summary-card";
import { ProjectTabs } from "@/components/campaigns/project-tabs";
import { ProjectTeam, type TeamGroup, type TeamInvite, type TeamTask } from "@/components/campaigns/project-team";
import { listServingInvitations } from "@/server/serving";
import { servingPageLink } from "@/lib/site-address";
import { ProjectOverview, type OverviewTile } from "@/components/campaigns/project-overview";
import { RestoreProject } from "@/components/campaigns/restore-project";
import { projectSections, type ModuleKey } from "@/lib/campaign-wizard";
import { listConnectLinks } from "@/server/connect-links";
import { blogEnabled } from "@/server/blog-mode";
import { ProjectOptions } from "@/components/campaigns/project-options";
import { getCampaignBoards } from "@/server/campaign-boards";
import { getCampaignBudget } from "@/server/campaign-budget";
import { listCampaignTeam } from "@/server/campaign-team";
import { teamTrips } from "@/server/blog-team";
import { ministerDirectoryEnabled } from "@/server/minister-profile";
import { eventPhase } from "@/lib/event-view";
import { formatCents } from "@/lib/fundraising";
import { initials } from "@/lib/volunteer-roster-ui";
import { uuidInput } from "@/lib/contact-input";
import { placeLine } from "@/lib/campaigns";
import { timeZoneOrDefault, zonedIsoDate } from "@/lib/time-zone";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Campaigns"))("pageTitle") };
}

const projectTabIds = ["overview", "tasks", "team", "budget", "report"] as const;

/**
 * A project (campaign) as one record screen: the summary card, then in-screen tabs. Overview shows the four figures and the upcoming milestones (with the
 * setup blocks that have no tab yet below them); Tasks, Team and Budget are the shared task views, Volunteers teams view and campaign budget, each for this
 * project only. A tab shows only when the server let this person read what is on it.
 */
export default async function CampaignPage({ params }: { params: Promise<{ tenantId: string; campaignId: string }> }) {
  const t = await getTranslations("Campaigns"), connectText = await getTranslations("ConnectLinks"), session = await pageSession(), { tenantId, campaignId } = await params;
  if (!uuidInput.safeParse(tenantId).success || !uuidInput.safeParse(campaignId).success) notFound();
  const campaign = await getCampaign(getDb(), session.user.id, tenantId, campaignId)
    .catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!campaign) notFound();
  noteRecentOpen(session.user.id, tenantId, "campaign", campaignId);
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  // An archived project is read only: the server refuses every change, so no write control is drawn.
  const archived = campaign.archivedAt !== null;
  const canArchive = workspace ? can(workspace.role, "campaigns:activate") : false;
  const canActivate = !archived && canArchive;
  // The setup checklist is for the people who set the campaign up (they can write campaigns), not for read-only members.
  const checklist = !archived && workspace && can(workspace.role, "campaigns:write") ? await getChecklist(getDb(), session.user.id, tenantId, campaignId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  const dashboard = workspace && can(workspace.role, "campaigns:write") ? await getCampaignOverview(getDb(), session.user.id, tenantId, campaignId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  // CW-11: owners and admins also see the campaign's follow-up counts and team. Any refusal simply hides the card.
  const followUp = !archived && workspace && can(workspace.role, "followup:manage") ? await Promise.all([
    campaignFollowUpCounts(getDb(), session.user.id, tenantId, campaignId), campaignFollowUpTeam(getDb(), session.user.id, tenantId, campaignId),
    listAssignableMembers(getDb(), session.user.id, tenantId),
  ]).then(([counts, team, members]) => ({ counts, team, members }), (error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  // Fundraising pledge campaigns: goal, raised and progress for people with Giving; hidden where the module is off or access is refused.
  const fundraising = workspace && fundraisingEnabled() && can(workspace.role, "fundraising:read")
    ? await campaignFundraising(getDb(), session.user.id, tenantId, campaignId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  // Campaign events: people who can write campaigns see the linked events Events shows them; Events owners/admins also get the add/remove controls.
  const campaignEvents = dashboard ? await listCampaignEvents(getDb(), session.user.id, tenantId, campaignId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  const eventCandidates = campaignEvents?.manage ? await campaignEventCandidates(getDb(), session.user.id, tenantId, campaignId).catch((error: unknown) => { if (error instanceof AccessError) return []; throw error; }) : [];
  // Campaign charts: anyone who can read the campaign; each chart checks its own module's permission and switch (`campaignSummary`).
  const summary = await campaignSummary(getDb(), session.user.id, tenantId, campaignId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  const format = await getFormatter(), locale = await getLocale(), project = await getTranslations("CampaignProject"), departmentNames = await getTranslations("CampaignWizard.departments");
  const denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const [boardsView, team, budgetView] = await Promise.all([
    getCampaignBoards(getDb(), session.user.id, tenantId, campaignId).catch(denied), listCampaignTeam(getDb(), session.user.id, tenantId, campaignId).catch(denied),
    getCampaignBudget(getDb(), session.user.id, tenantId, campaignId).catch(denied),
  ]);
  const reportView = await getCampaignReport(getDb(), session.user.id, tenantId, campaignId).catch(denied);
  const allTasks = boardsView?.boards.flatMap((entry) => entry.tasks) ?? [], tasksDone = allTasks.filter((task) => task.status === "done").length;
  // The tools the project uses decide what this page shows; one that already holds something stays, whatever the list says.
  const links = !archived && !projectSections(campaign.tools).links ? await listConnectLinks(getDb(), session.user.id, tenantId, campaignId).catch(denied) : null;
  const holds = (yes: unknown, ...keys: ModuleKey[]) => (yes ? keys : []);
  const used = [
    ...holds(allTasks.length || boardsView?.milestones.length, "tasks_boards"),
    ...holds(team?.departments.some((department) => department.placements.length) || team?.invitations.some((invitation) => invitation.state === "pending"), "departments_teams", "volunteer_management"),
    ...holds(budgetView?.categories.some((entry) => entry.planned || entry.spentCents !== "0"), "budget_expenses"),
    ...holds(campaignEvents?.events.length, "events_checkin"),
    ...holds(fundraising?.fundraising, "fundraising_donations"),
    ...holds(links?.links.length, "registration_forms", "qr_response_forms"),
    ...holds(followUp && (followUp.team.length || Object.values(followUp.counts).some(Boolean)), "discipleship_follow_up"),
  ];
  const shows = projectSections(campaign.tools, used);
  const upcomingEvents = campaignEvents ? campaignEvents.events.filter((event) => eventPhase(event, serverNow()) === "upcoming").length : null;
  // "Funds raised" is the figure of Budget and report: the fundraiser and the gifts given straight to the project (in the fundraiser's currency, else the budget's).
  const fundraiser = fundraising?.fundraising?.totals ? fundraising.fundraising : null;
  const raised = fundraiser ?? (budgetView?.raisedCents && budgetView.currency && budgetView.raisedCents !== "0" ? { currency: budgetView.currency, goalCents: "0" } : null);
  const raisedCents = fundraiser ? fundraising!.projectRaisedCents : raised ? budgetView!.raisedCents : null;
  const milestones = (boardsView?.milestones ?? []).filter((milestone) => !milestone.reached).sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999")).slice(0, 5);
  const teamPeople = team?.people ?? [];
  const boardsT = await getTranslations("CampaignBoards");
  const departmentOf = (board: string | null) => board === null || board === "general" ? boardsT("general") : departmentNames(board as "volunteers");
  const nameOf = new Map(teamPeople.map((person) => [person.userId, person.name]));
  const roleOf = new Map(team?.teams.map((entry) => [entry.department, entry.roleId]) ?? []);
  const groups: TeamGroup[] = (team?.departments ?? []).map((department) => ({ key: department.key, roleId: roleOf.get(department.key) ?? null,
    placements: department.placements.map((placement) => ({ ...placement, name: nameOf.get(placement.userId) ?? "" })) }));
  const teamTasks: Record<string, TeamTask[]> = {};
  for (const task of allTasks) if (task.assigneeId) (teamTasks[task.assigneeId] ??= []).push({ id: task.id, title: task.title, status: task.status, due: task.dueDate ? format.dateTime(new Date(`${task.dueDate}T12:00:00Z`), { month: "long", day: "numeric", timeZone: "UTC" }) : null });
  // Invitations from the project wizard, and those made in Volunteers for one of the project's teams.
  const servingUrl = servingPageLink(), ago = (at: string) => serverNow() - Date.parse(at) < 3_600_000 ? project("justNow") : format.relativeTime(new Date(at), serverNow());
  let invitesFailed = false;
  const canInvite = Boolean(!archived && team?.manage && workspace && can(workspace.role, "volunteers:manage") && can(workspace.role, "campaigns:write"));
  const invitations: TeamInvite[] = team?.manage ? [
    ...team.invitations.flatMap((invite) => invite.state === "pending" ? [{ id: invite.id, source: "project" as const, who: invite.label, team: invite.department, when: ago(invite.createdAt), canResend: true }] : []),
    ...(canInvite ? (await Promise.all(team.teams.map(async (entry) => (await listServingInvitations(getDb(), session.user.id, tenantId, entry.roleId).catch(() => { invitesFailed = true; return []; }))
      .flatMap((invite) => invite.state === "pending" ? [{ id: invite.id, source: "serving" as const, who: ("email" in invite ? invite.email : invite.name) ?? "", team: entry.department, when: ago(invite.createdAt), canResend: invite.canResend }] : [])))).flat() : []),
  ] : [];
  const upcoming = campaignEvents ? campaignEvents.events.filter((event) => eventPhase(event, serverNow()) === "upcoming").map((event) => ({ id: event.id, title: event.title, startsAt: event.startsAt, timeZone: event.timeZone })) : null;
  const details = [
    [t("location"), [campaign.cityRegion, campaign.country].filter(Boolean).join(", ") || t("notSet")],
    [t("dates"), [campaign.startDate, campaign.endDate].filter((date) => date !== null).map((date) => format.dateTime(new Date(`${date}T00:00:00Z`), { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })).join(" – ") || t("notSet")],
    [t("timeZone"), campaign.timeZone ?? t("notSet")],
    [t("structure"), campaign.structure ? t(`structures.${campaign.structure}`) : t("notSet")],
    [t("owner"), campaign.ownerUserId === session.user.id ? t("you") : campaign.ownerName.trim() || t("workspaceMember")],
  ];
  const money = (cents: string, currency: string) => formatCents(cents, currency, locale);
  const available = (tab: string) => tab === "tasks" ? shows.tasks && boardsView !== null : tab === "team" ? shows.team && team !== null : tab === "budget" ? shows.budget && budgetView !== null : reportView !== null;
  const overview = <>
    <CampaignCover tenantId={tenantId} campaignId={campaignId} type={campaign.type} coverFileId={campaign.coverFileId} alt={t("coverAlt", { name: campaign.name })} />
    {canActivate && <div className="max-lg:hidden"><CampaignStatusAction tenantId={tenantId} campaignId={campaignId} status={campaign.status} /></div>}
    <ProjectOverview
      tiles={archived ? [
        { id: "raised", value: raised && raisedCents !== null ? money(raisedCents, raised.currency) : "—", percent: null },
      ] : ([
        { id: "tasks", value: boardsView ? format.number(tasksDone, "integer") : "—", of: boardsView ? project("of", { total: format.number(allTasks.length, "integer") }) : undefined, percent: boardsView ? (allTasks.length ? (tasksDone / allTasks.length) * 100 : 0) : null },
        { id: "team", value: team ? format.number(teamPeople.length, "integer") : "—" },
        { id: "raised", value: raised && raisedCents !== null ? money(raisedCents, raised.currency) : "—", of: fundraiser && raisedCents !== null ? project("of", { total: money(fundraiser.goalCents, fundraiser.currency) }) : undefined,
          percent: raised && raisedCents !== null && BigInt(raised.goalCents) > 0n ? Math.min(100, Number((BigInt(raisedCents) * 100n) / BigInt(raised.goalCents))) : null },
        { id: "events", value: upcomingEvents === null ? "—" : format.number(upcomingEvents, "integer") },
      ] as OverviewTile[]).filter((tile) => tile.id === "raised" ? shows.fundraising : shows[tile.id])}
      events={shows.events ? upcoming : null} tabs={projectTabIds.filter((id) => id !== "overview" && available(id))}
      milestones={(shows.tasks ? milestones : []).map((milestone) => ({ id: milestone.id, title: milestone.title, dueDate: milestone.dueDate, department: departmentOf(milestone.board), tasks: milestone.tasks, tasksDone: milestone.tasksDone }))}
      showMilestones={shows.tasks} description={campaign.description ?? ""} lead={campaign.ownerUserId === session.user.id ? t("you") : campaign.ownerName.trim() || t("workspaceMember")} />
    {dashboard && <CampaignDashboard overview={dashboard} connectHref={archived ? null : `/workspaces/${tenantId}/campaigns/${campaignId}/connect`} formHref={workspace && can(workspace.role, "crm:forms_manage") ? `/workspaces/${tenantId}/crm/forms` : null} />}
    {summary && shows.analytics && <CampaignCharts summary={summary} />}
    {campaignEvents && shows.events && <CampaignEvents tenantId={tenantId} campaignId={campaignId} campaignName={campaign.name} view={archived ? { ...campaignEvents, manage: false } : campaignEvents} candidates={eventCandidates} now={serverNow()} />}
    {followUp && shows.followUp && <CampaignFollowUp tenantId={tenantId} campaignId={campaignId} {...followUp} />}
    {!archived && workspace && <LinkedRecords tenantId={tenantId} campaignId={campaignId} />}
    {fundraising && shows.fundraising && <CampaignFundraisingCard tenantId={tenantId} campaignId={campaignId} campaignName={campaign.name} {...fundraising} canManage={!archived && can(workspace!.role, "fundraising:manage")} />}
    {checklist && <CampaignChecklist tenantId={tenantId} campaignId={campaignId} initial={checklist} />}
    <Card><CardHeader><CardTitle className="flex items-center gap-2"><Info className="size-4 text-muted-foreground" aria-hidden="true" />{t("details")}</CardTitle></CardHeader><CardContent>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{details.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm">{value}</dd></div>)}</dl>
      {campaign.mission && <div className="mt-4"><h2 className="text-xs text-muted-foreground">{t("mission")}</h2><p className="mt-1 whitespace-pre-wrap break-words text-sm">{campaign.mission}</p></div>}
    </CardContent></Card>
    {!archived && shows.links && <Card><CardContent className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3"><QrCode className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0"><h2 className="text-base font-semibold">{connectText("openLinks")}</h2></div></div>
      <Button asChild variant="outline" className="min-h-11"><Link href={`/workspaces/${tenantId}/campaigns/${campaignId}/connect`}>{connectText("openLinks")}</Link></Button>
    </CardContent></Card>}
    {campaign.status === "draft" && <p className="text-xs text-muted-foreground">{t("draftNote")}</p>}
  </>;
  const today = zonedIsoDate(new Date(), timeZoneOrDefault(workspace?.timeZone));
  const panels: Record<string, React.ReactNode> = {
    overview,
    ...(boardsView && shows.tasks ? { tasks: <CampaignBoards tenantId={tenantId} campaignId={campaignId} initial={boardsView} today={today} /> } : {}),
    ...(team && shows.team ? { team: <ProjectTeam tenantId={tenantId} campaignId={campaignId} projectName={campaign.name} manage={!archived && team.manage} canInvite={canInvite} groups={groups} candidates={team.candidates} tasks={teamTasks} invitations={invitations} invitesFailed={invitesFailed} servingUrl={servingUrl} volunteersHref={workspace && can(workspace.role, "volunteers:manage") ? `/workspaces/${tenantId}/volunteers?tab=teams` : null} ministersHref={ministerDirectoryEnabled() && workspace && can(workspace.role, "contacts:read") ? `/workspaces/${tenantId}/ministers` : null} /> } : {}),
    ...(reportView ? { report: <CampaignReport tenantId={tenantId} campaignId={campaignId} initial={reportView} /> } : {}),
    ...(budgetView && shows.budget ? { budget: <CampaignBudget tenantId={tenantId} campaignId={campaignId} initial={archived ? { ...budgetView, manage: false } : budgetView} raisedCents={budgetView.raisedCents} ledgerHref={`/workspaces/${tenantId}/giving/ledger?tab=budget&campaign=${campaignId}`} /> } : {}),
  };
  const tabs = projectTabIds.filter((id) => panels[id]).map((id) => ({ id, label: project(`tabs.${id}`) }));
  const percent = allTasks.length ? Math.round((tasksDone / allTasks.length) * 100) : 0;
  const nextSteps: NextStepAction[] = !archived && workspace ? [
      ...eventsEnabled() && can(workspace.role, "communities:manage") && can(workspace.role, "campaigns:write") ? [{ label: "addEvent" as const, kind: "event" as const, project: { id: campaignId, name: campaign.name } }] : [],
      ...fundraisingEnabled() && can(workspace.role, "fundraising:manage") ? [{ label: "addFundraiser" as const, kind: "fundraiser" as const, project: { id: campaignId, name: campaign.name } }] : [],
  ] : [];
  return <div className="space-y-4">
    <Button variant="link" asChild className="h-auto min-h-11 px-0 text-muted-foreground max-lg:hidden lg:min-h-0"><Link href={`/workspaces/${tenantId}/campaigns`}><ArrowLeft className="size-4" aria-hidden="true" />{t("backToCampaigns")}</Link></Button>
    <ProjectOptions tripAlbumHref={campaign.type === "mission_trip" && (await teamTrips(getDb(), session.user.id)).some((trip) => trip.campaignId === campaignId) ? `/account/trips/${tenantId}/${campaignId}` : null} canReport={Boolean(!archived && blogEnabled() && workspace && can(workspace.role, "blog:manage"))} openWork={{ tasks: allTasks.length - tasksDone, followUps: followUp ? followUp.counts.waiting + followUp.counts.assigned + followUp.counts.connected : 0 }} next={nextSteps} tenantId={tenantId} campaignId={campaignId} status={campaign.status} canChangeStatus={canActivate} canArchive={canArchive} archived={archived} teamEnabled={team !== null && shows.team} tools={campaign.tools} usedTools={used} canChangeTools={canActivate} backHref={`/workspaces/${tenantId}/campaigns`} pinned={await isHomePinned(getDb(), session.user.id, tenantId, "project", campaignId)}
      details={{ name: campaign.name, description: campaign.description, place: placeLine(campaign.cityRegion, campaign.country), startDate: campaign.startDate, endDate: campaign.endDate, timeZone: campaign.timeZone }} ministryZone={timeZoneOrDefault(workspace?.timeZone)} />
    <ProjectSummaryCard name={campaign.name} type={t(`types.${campaign.type}`)} status={archived ? project("archived") : t(`statuses.${campaign.status}`)} activeLabel={t("statuses.active")} done={tasksDone} total={allTasks.length}
      progressLabel={allTasks.length ? project("tasksProgressLong", { done: tasksDone, total: allTasks.length, percent }) : project("noTasks")} people={(shows.team ? teamPeople : []).slice(0, 4).map((person) => person.name || initials(null))}
      moreLabel={shows.team && teamPeople.length > 4 ? project("morePeople", { count: teamPeople.length - 4 }) : null} viewTeamLabel={project("viewTeam")} teamEnabled={team !== null && shows.team} showProgress={shows.tasks}
      progress={!archived} action={archived && canArchive ? <RestoreProject tenantId={tenantId} campaignId={campaignId} /> : undefined} />
    {/* The server keeps an archived project's tasks and team closed until it is restored; nothing is lost. */}
    {archived && <p className="text-sm text-muted-foreground" data-project-archived-note="">{project("archivedNote")}</p>}
    <ProjectTabs label={project("tabsLabel")} tabs={tabs} panels={panels} />
  </div>;
}
