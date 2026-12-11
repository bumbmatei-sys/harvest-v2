import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { ArrowLeft, Flag, Kanban, PiggyBank, QrCode } from "lucide-react";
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
import { uuidInput } from "@/lib/contact-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Campaigns"))("pageTitle") };
}

export default async function CampaignPage({ params }: { params: Promise<{ tenantId: string; campaignId: string }> }) {
  const t = await getTranslations("Campaigns"), links = await getTranslations("ConnectLinks"), session = await pageSession(), { tenantId, campaignId } = await params;
  if (!uuidInput.safeParse(tenantId).success || !uuidInput.safeParse(campaignId).success) notFound();
  const campaign = await getCampaign(getDb(), session.user.id, tenantId, campaignId)
    .catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!campaign) notFound();
  noteRecentOpen(session.user.id, tenantId, "campaign", campaignId);
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  const canActivate = workspace ? can(workspace.role, "campaigns:activate") : false;
  // The setup checklist is for the people who set the campaign up (they can write campaigns), not for read-only members.
  const checklist = workspace && can(workspace.role, "campaigns:write") ? await getChecklist(getDb(), session.user.id, tenantId, campaignId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  const overview = workspace && can(workspace.role, "campaigns:write") ? await getCampaignOverview(getDb(), session.user.id, tenantId, campaignId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  // CW-11: owners and admins also see the campaign's follow-up counts and team. Any refusal simply hides the card.
  const followUp = workspace && can(workspace.role, "followup:manage") ? await Promise.all([
    campaignFollowUpCounts(getDb(), session.user.id, tenantId, campaignId), campaignFollowUpTeam(getDb(), session.user.id, tenantId, campaignId),
    listAssignableMembers(getDb(), session.user.id, tenantId),
  ]).then(([counts, team, members]) => ({ counts, team, members }), (error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  // Fundraising pledge campaigns: goal, raised and progress for people with Giving; hidden where the module is off or access is refused.
  const fundraising = workspace && fundraisingEnabled() && can(workspace.role, "fundraising:read")
    ? await campaignFundraising(getDb(), session.user.id, tenantId, campaignId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  // Campaign events: people who can write campaigns see the linked events Events shows them; Events owners/admins also get the add/remove controls.
  const campaignEvents = overview ? await listCampaignEvents(getDb(), session.user.id, tenantId, campaignId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null;
  const eventCandidates = campaignEvents?.manage ? await campaignEventCandidates(getDb(), session.user.id, tenantId, campaignId).catch((error: unknown) => { if (error instanceof AccessError) return []; throw error; }) : [];
  // Campaign charts: anyone who can read the campaign; each chart checks its own module's permission and switch (`campaignSummary`).
  const summary = await campaignSummary(getDb(), session.user.id, tenantId, campaignId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  const format = await getFormatter(), boards = await getTranslations("CampaignBoards"), budget = await getTranslations("CampaignBudget");
  const details = [
    [t("location"), [campaign.cityRegion, campaign.country].filter(Boolean).join(", ") || t("notSet")],
    [t("dates"), [campaign.startDate, campaign.endDate].filter((date) => date !== null).map((date) => format.dateTime(new Date(`${date}T00:00:00Z`), { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })).join(" – ") || t("notSet")],
    [t("timeZone"), campaign.timeZone ?? t("notSet")],
    [t("structure"), campaign.structure ? t(`structures.${campaign.structure}`) : t("notSet")],
    [t("owner"), campaign.ownerUserId === session.user.id ? t("you") : campaign.ownerName.trim() || t("workspaceMember")],
  ];
  // Phones: the shell top bar has the back button, so the in-page back link and the tool cards' helper lines are desktop only.
  return <div className="space-y-4">
    <Button variant="link" asChild className="h-auto min-h-11 px-0 text-muted-foreground max-lg:hidden lg:min-h-0"><Link href={`/workspaces/${tenantId}/campaigns`}><ArrowLeft className="size-4" aria-hidden="true" />{t("backToCampaigns")}</Link></Button>
    <CampaignCover tenantId={tenantId} campaignId={campaignId} coverFileId={campaign.coverFileId} alt={t("coverAlt", { name: campaign.name })} />
    <div><h1 className="break-words text-2xl font-semibold tracking-tight">{campaign.name}</h1>
      <div className="mt-2 flex flex-wrap items-center gap-2"><Badge variant="outline">{t(`types.${campaign.type}`)}</Badge><Badge variant="secondary">{t(`statuses.${campaign.status}`)}</Badge></div>
      {campaign.description && <p className="mt-3 whitespace-pre-wrap break-words text-sm text-muted-foreground">{campaign.description}</p>}
    </div>
    {canActivate && <CampaignStatusAction tenantId={tenantId} campaignId={campaignId} status={campaign.status} />}
    {overview && <CampaignDashboard overview={overview} connectHref={`/workspaces/${tenantId}/campaigns/${campaignId}/connect`} formHref={workspace && can(workspace.role, "crm:forms_manage") ? `/workspaces/${tenantId}/crm/forms` : null} />}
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
      <div className="flex min-w-0 items-start gap-3"><Kanban className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0"><h2 className="text-base font-semibold">{boards("pageTitle")}</h2><p className="text-sm text-muted-foreground max-lg:hidden">{boards("openDescription")}</p></div></div>
      <Button asChild variant="outline" className="min-h-11"><Link href={`/workspaces/${tenantId}/campaigns/${campaignId}/boards`}>{boards("open")}</Link></Button>
    </CardContent></Card>
    <Card><CardContent className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3"><PiggyBank className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0"><h2 className="text-base font-semibold">{budget("pageTitle")}</h2><p className="text-sm text-muted-foreground max-lg:hidden">{budget("openDescription")}</p></div></div>
      <Button asChild variant="outline" className="min-h-11"><Link href={`/workspaces/${tenantId}/campaigns/${campaignId}/budget`}>{budget("open")}</Link></Button>
    </CardContent></Card>
    <Card><CardContent className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3"><QrCode className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0"><h2 className="text-base font-semibold">{links("openLinks")}</h2><p className="text-sm text-muted-foreground max-lg:hidden">{links("openLinksDescription")}</p></div></div>
      <Button asChild variant="outline" className="min-h-11"><Link href={`/workspaces/${tenantId}/campaigns/${campaignId}/connect`}>{links("openLinks")}</Link></Button>
    </CardContent></Card>
    {!overview && <Empty className="border border-solid bg-card py-16"><EmptyHeader><EmptyMedia variant="icon"><Flag aria-hidden="true" /></EmptyMedia>
      <EmptyTitle><h2>{t("dashboardTitle")}</h2></EmptyTitle><EmptyDescription>{t("dashboardDescription")}</EmptyDescription>
    </EmptyHeader></Empty>}
    {campaign.status === "draft" && <p className="text-xs text-muted-foreground">{t("draftNote")}</p>}
  </div>;
}
