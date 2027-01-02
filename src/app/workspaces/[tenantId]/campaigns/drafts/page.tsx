import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { listDrafts } from "@/server/campaign-wizard";
import { listWizardMembers } from "@/server/campaign-wizard-members";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { Button } from "@/components/ui/button";
import { Pagination, PaginationContent, PaginationItem } from "@/components/ui/pagination";
import { listCampaigns } from "@/server/campaigns";
import { campaignPage } from "@/lib/campaigns-input";
import { DraftsList } from "@/components/campaigns/drafts-list";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("CampaignWizard"))("draftsPageTitle") };
}

export default async function CampaignDraftsPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ page?: string }> }) {
  const t = await getTranslations("CampaignWizard"), list = await getTranslations("Campaigns"), session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) notFound();
  const db = getDb(), denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, session.user.id, tenantId).catch(denied);
  if (!workspace) notFound();
  const result = await listDrafts(db, session.user.id, tenantId).catch(denied);
  if (!result) notFound();
  const page = campaignPage.safeParse((await searchParams).page);
  const planning = await listCampaigns(db, session.user.id, tenantId, page.success ? page.data : 1, { ongoing: true, planning: true }).catch(denied);
  if (!planning) notFound();
  const at = (number: number) => `/workspaces/${tenantId}/campaigns/drafts?page=${number}`;
  const members = (await listWizardMembers(db, session.user.id, tenantId).catch(denied)) ?? [];
  const canStart = can(workspace.role, "campaigns:write");
  return <div className="min-w-0 space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-page-title font-semibold tracking-tight">{t("draftsTitle")}</h1><p className="mt-1 text-sm text-muted-foreground">{t("draftsAll")}</p></div>
      {/* With no draft the empty state carries New project, once. */}
      {canStart && result.drafts.length + planning.campaigns.length > 0 && <Button asChild data-round="" className="min-h-11 max-lg:rounded-full max-lg:px-5"><Link href={`/workspaces/${tenantId}/campaigns/new`}>{t("newCampaign")}</Link></Button>}
    </div>
    <DraftsList tenantId={tenantId} viewerId={session.user.id} role={workspace.role} canStart={canStart} creators={Object.fromEntries(members.map((member) => [member.id, member.name]))}
      rows={result.drafts.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }))} projects={planning.campaigns.map(({ id, name, type }) => ({ id, name, type }))} />
    {(planning.total > planning.pageSize || planning.page > 1) && <Pagination aria-label={t("draftsTitle")}><PaginationContent>
      {planning.page > 1 && <PaginationItem><Button variant="outline" className="h-11 lg:h-9" asChild><Link href={at(planning.page - 1)}>{list("previous")}</Link></Button></PaginationItem>}
      <PaginationItem><span className="px-3 text-sm text-muted-foreground">{list("page", { page: planning.page })}</span></PaginationItem>
      {planning.page * planning.pageSize < planning.total && <PaginationItem><Button variant="outline" className="h-11 lg:h-9" asChild><Link href={at(planning.page + 1)}>{list("next")}</Link></Button></PaginationItem>}
    </PaginationContent></Pagination>}
  </div>;
}
