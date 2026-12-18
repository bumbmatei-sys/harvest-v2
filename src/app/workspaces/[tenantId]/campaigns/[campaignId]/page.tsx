import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, CalendarDays, CircleCheck, Flag, HandCoins, QrCode, UsersRound } from "lucide-react";
import { getDb } from "@/db/client";
import { getCampaign } from "@/server/campaigns";
import { pageSession } from "@/server/page-session";
import { noteRecentOpen } from "@/server/recent-open";
import { getWorkspace } from "@/server/workspaces";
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
import { CampaignCover } from "@/components/campaigns/campaign-cover";
import { CampaignChecklist } from "@/components/campaigns/campaign-checklist";
import { CampaignStatusAction } from "@/components/campaigns/campaign-status-action";
import { CampaignBoards } from "@/components/campaigns/campaign-boards";
import { CampaignBudget } from "@/components/campaigns/campaign-budget";
import { ProjectMetricCard } from "@/components/campaigns/project-metric-card";
import { ProjectSummaryCard } from "@/components/campaigns/project-summary-card";
import { ProjectTabs } from "@/components/campaigns/project-tabs";
import { ProjectTeam } from "@/components/campaigns/project-team";
import { getCampaignBoards } from "@/server/campaign-boards";
import { getCampaignBudget } from "@/server/campaign-budget";
import { listCampaignTeam } from "@/server/campaign-team";
import { eventPhase } from "@/lib/event-view";
import { formatCents } from "@/lib/fundraising";
import { initials } from "@/lib/volunteer-roster-ui";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { uuidInput } from "@/lib/contact-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Campaigns"))("pageTitle") };
}

const projectTabIds = ["overview", "tasks", "team", "budget"] as const;

/**
 * A project (campaign) as one record screen: the summary card, then in-screen tabs. Overview shows the four figures and the upcoming milestones (with the
 * setup blocks that have no tab yet below them); Tasks, Team and Budget are the shared task views, Volunteers teams view and campaign budget, each for this
 * project only. A tab shows only when the server let this person read what is on it.
 */
export default async function CampaignPage({ params, searchParams }: { params: Promise<{ tenantId: string; campaignId: string }>; searchParams: Promise<{ tab?: string }> }) {
  const t = await getTranslations("Campaigns"), links = await getTranslations("ConnectLinks"), session = await pageSession(), { tenantId, campaignId } = await params, query = await searchParams;
  if (!uuidInput.safeParse(tenantId).success || !uuidInput.safeParse(campaignId).success) notFound();
  const campaign = await getCampaign(getDb(), session.user.id, tenantId, campaignId)
    .catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!campaign) notFound();
  noteRecentOpen(session.user.id, tenantId, "campaign", campaignId);
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  const canActivate = workspace ? can(workspace.role, "campaigns:activate") : false;
  // The setup checklist is for the people who set the campaign up (they can write campaigns), not for read-only members.
  const checklist = workspace && can(workspace.role, "campaigns:write") ? await getChecklist(getDb(), session.user.id, tenantId, campaignId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  const dashboard = workspace && can(workspace.role, "campaigns:write") ? await getCampaignOverview(getDb(), session.user.id, tenantId, campaignId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  // CW-11: owners and admins also see the campaign's follow-up counts and team. Any refusal simply hides the card.
  const followUp = workspace && can(workspace.role, "followup:manage") ? await Promise.all([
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
  const allTasks = boardsView?.boards.flatMap((entry) => entry.tasks) ?? [], tasksDone = allTasks.filter((task) => task.status === "done").length;
  const upcomingEvents = campaignEvents ? campaignEvents.events.filter((event) => eventPhase(event, serverNow()) === "upcoming").length : null;
  const raised = fundraising?.fundraising?.totals ? fundraising.fundraising : null;
  const raisedCents = raised?.totals?.raisedCents ?? null;
  const milestones = (boardsView?.milestones ?? []).filter((milestone) => !milestone.reached).sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999")).slice(0, 5);
  const day = (value: string) => format.dateTime(new Date(`${value}T12:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
  const teamPeople = team?.people ?? [];
  const details = [
    [t("location"), [campaign.cityRegion, campaign.country].filter(Boolean).join(", ") || t("notSet")],
    [t("dates"), [campaign.startDate, campaign.endDate].filter((date) => date !== null).map((date) => format.dateTime(new Date(`${date}T00:00:00Z`), { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })).join(" – ") || t("notSet")],
    [t("timeZone"), campaign.timeZone ?? t("notSet")],
    [t("structure"), campaign.structure ? t(`structures.${campaign.structure}`) : t("notSet")],
    [t("owner"), campaign.ownerUserId === session.user.id ? t("you") : campaign.ownerName.trim() || t("workspaceMember")],
  ];
  // Phones: the shell top bar has the back button, so the in-page back link is desktop only.
  const money = (cents: string, currency: string) => formatCents(cents, currency, locale);
  const overview = <>
    <CampaignCover tenantId={tenantId} campaignId={campaignId} coverFileId={campaign.coverFileId} alt={t("coverAlt", { name: campaign.name })} />
    {canActivate && <CampaignStatusAction tenantId={tenantId} campaignId={campaignId} status={campaign.status} />}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-project-metrics="">
      <ProjectMetricCard data-metric="tasks" label={project("tasksCompleted")} icon={CircleCheck} value={boardsView ? format.number(tasksDone, "integer") : "—"}
        of={boardsView ? project("of", { total: format.number(allTasks.length, "integer") }) : undefined} percent={boardsView && allTasks.length ? (tasksDone / allTasks.length) * 100 : boardsView ? 0 : null} />
      <ProjectMetricCard data-metric="team" label={project("teamMembers")} icon={UsersRound} value={team ? format.number(teamPeople.length, "integer") : "—"} />
      <ProjectMetricCard data-metric="raised" label={project("fundsRaised")} icon={HandCoins} value={raised && raisedCents !== null ? money(raisedCents, raised.currency) : "—"}
        of={raised && raisedCents !== null ? project("of", { total: money(raised.goalCents, raised.currency) }) : undefined}
        percent={raised && raisedCents !== null && BigInt(raised.goalCents) > 0n ? Math.min(100, Number((BigInt(raisedCents) * 100n) / BigInt(raised.goalCents))) : null} />
      <ProjectMetricCard data-metric="events" label={project("upcomingEvents")} icon={CalendarDays} value={upcomingEvents === null ? "—" : format.number(upcomingEvents, "integer")} />
    </div>
    {boardsView && <Card data-project-milestones=""><CardHeader><CardTitle><h2 className="text-base font-semibold">{project("upcomingMilestones")}</h2></CardTitle></CardHeader><CardContent className="px-2">
      {milestones.length ? <ItemGroup>{milestones.map((milestone) => <div key={milestone.id} role="listitem"><Item size="sm">
        <ItemMedia variant="icon"><Flag aria-hidden="true" /></ItemMedia>
        <ItemContent><ItemTitle className="break-words">{milestone.title}</ItemTitle>
          <ItemDescription className="tabular-nums">{[milestone.dueDate ? day(milestone.dueDate) : project("noDate"), milestone.tasks ? project("milestoneTasks", { done: milestone.tasksDone, total: milestone.tasks }) : ""].filter(Boolean).join(" · ")}</ItemDescription></ItemContent>
      </Item></div>)}</ItemGroup> : <p className="px-2 py-3 text-sm text-muted-foreground">{project("noMilestones")}</p>}
    </CardContent></Card>}
    {dashboard && <CampaignDashboard overview={dashboard} connectHref={`/workspaces/${tenantId}/campaigns/${campaignId}/connect`} formHref={workspace && can(workspace.role, "crm:forms_manage") ? `/workspaces/${tenantId}/crm/forms` : null} />}
    {summary && <CampaignCharts summary={summary} />}
    {campaignEvents && <CampaignEvents tenantId={tenantId} campaignId={campaignId} view={campaignEvents} candidates={eventCandidates} now={serverNow()} />}
    {followUp && <CampaignFollowUp tenantId={tenantId} campaignId={campaignId} {...followUp} />}
    {fundraising && <CampaignFundraisingCard tenantId={tenantId} campaignId={campaignId} campaignName={campaign.name} {...fundraising} canManage={can(workspace!.role, "fundraising:manage")} />}
    {checklist && <CampaignChecklist tenantId={tenantId} campaignId={campaignId} initial={checklist} />}
    <Card><CardHeader><CardTitle>{t("details")}</CardTitle></CardHeader><CardContent>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{details.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm">{value}</dd></div>)}</dl>
      {campaign.mission && <div className="mt-4"><h2 className="text-xs text-muted-foreground">{t("mission")}</h2><p className="mt-1 whitespace-pre-wrap break-words text-sm">{campaign.mission}</p></div>}
    </CardContent></Card>
    <Card><CardContent className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3"><QrCode className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0"><h2 className="text-base font-semibold">{links("openLinks")}</h2></div></div>
      <Button asChild variant="outline" className="min-h-11"><Link href={`/workspaces/${tenantId}/campaigns/${campaignId}/connect`}>{links("openLinks")}</Link></Button>
    </CardContent></Card>
    {campaign.status === "draft" && <p className="text-xs text-muted-foreground">{t("draftNote")}</p>}
  </>;
  const today = new Date().toISOString().slice(0, 10);
  const panels: Record<string, React.ReactNode> = {
    overview,
    ...(boardsView ? { tasks: <CampaignBoards tenantId={tenantId} campaignId={campaignId} initial={boardsView} today={today} /> } : {}),
    ...(team ? { team: <ProjectTeam data={{ tenantId, me: session.user.id, today, timeZone: workspace?.timeZone ?? "UTC", departments: team.departments.map((department) => ({
      key: department.key, name: departmentNames(department.key as "volunteers"), people: department.placements.map((placement) => ({ userId: placement.userId, leader: placement.leader, name: teamPeople.find((person) => person.userId === placement.userId)?.name ?? "" })) })) }} /> } : {}),
    ...(budgetView ? { budget: <CampaignBudget tenantId={tenantId} campaignId={campaignId} initial={budgetView} raisedCents={raisedCents} /> } : {}),
  };
  const tabs = projectTabIds.filter((id) => panels[id]).map((id) => ({ id, label: project(`tabs.${id}`) }));
  return <div className="space-y-4">
    <Button variant="link" asChild className="h-auto min-h-11 px-0 text-muted-foreground max-lg:hidden lg:min-h-0"><Link href={`/workspaces/${tenantId}/campaigns`}><ArrowLeft className="size-4" aria-hidden="true" />{t("backToCampaigns")}</Link></Button>
    <ProjectSummaryCard name={campaign.name} type={t(`types.${campaign.type}`)} status={t(`statuses.${campaign.status}`)} done={tasksDone} total={allTasks.length}
      progressLabel={project("tasksProgress", { done: tasksDone, total: allTasks.length })} people={teamPeople.slice(0, 4).map((person) => person.name || initials(null))} moreLabel={teamPeople.length > 4 ? project("morePeople", { count: teamPeople.length - 4 }) : null} />
    <ProjectTabs label={project("tabsLabel")} tabs={tabs} initial={query.tab ?? "overview"} panels={panels} />
  </div>;
}
