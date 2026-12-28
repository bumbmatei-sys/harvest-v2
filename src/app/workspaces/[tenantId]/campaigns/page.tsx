import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PhoneLinksSheet } from "@/components/phone-nav/phone-links-sheet";
import { getTranslations } from "next-intl/server";
import { Ellipsis, FileText, LockKeyhole, Plus } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { listCampaigns } from "@/server/campaigns";
import { getWorkspace } from "@/server/workspaces";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { campaignPage } from "@/lib/campaigns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CampaignPhoneList } from "@/components/campaigns/campaign-phone-list";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { Pagination, PaginationContent, PaginationItem } from "@/components/ui/pagination";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("Campaigns"))("pageTitle") };
}

export default async function CampaignsPage({ params, searchParams }: {
  params: Promise<{ tenantId: string }>; searchParams: Promise<{ page?: string; status?: string }>;
}) {
  const t = await getTranslations("Campaigns"), wizard = await getTranslations("CampaignWizard"), session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) notFound();
  const query = await searchParams, completed = query.status === "completed", archived = query.status === "archived";
  // Projects in Planning are listed under Drafts, with the unfinished ones; the old address goes there.
  if (query.status === "planning") redirect(`/workspaces/${tenantId}/campaigns/drafts`);
  const page = campaignPage.safeParse(query.page);
  const read = (options: { completed?: boolean; ongoing?: boolean; planning?: boolean; archived?: boolean }) => listCampaigns(getDb(), session.user.id, tenantId, page.success ? page.data : 1, options)
    .catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  // All leaves ended campaigns out (they are under Completed), on phones and wide screens alike; archived ones are under Archived only.
  const result = await read(completed ? { completed } : archived ? { archived } : { ongoing: true });
  if (!result) notFound();
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  const canStart = workspace ? can(workspace.role, "campaigns:write") : false;
  const root = `/workspaces/${tenantId}/campaigns`;
  // The list itself (search, chips, rows or cards) is one component for phones and wide screens; `progress` joins each row once the list sends it.
  const pager = (data: { total: number; page: number; pageSize: number }, suffix = "") => (data.total > data.pageSize || data.page > 1) && <Pagination aria-label={t("title")}><PaginationContent>
    {data.page > 1 && <PaginationItem><Button variant="outline" className="h-11 lg:h-9" asChild><Link href={`${root}?page=${data.page - 1}${suffix}`}>{t("previous")}</Link></Button></PaginationItem>}
    <PaginationItem><span className="px-3 text-sm text-muted-foreground">{t("page", { page: data.page })}</span></PaginationItem>
    {data.page * data.pageSize < data.total && <PaginationItem><Button variant="outline" className="h-11 lg:h-9" asChild><Link href={`${root}?page=${data.page + 1}${suffix}`}>{t("next")}</Link></Button></PaginationItem>}
  </PaginationContent></Pagination>;
  const phoneRows = result.campaigns.map((campaign) => ({ id: campaign.id, name: campaign.name, type: campaign.type, status: campaign.status, mission: campaign.mission, endDate: campaign.endDate, tasks: campaign.tasks,
    progress: campaign.taskProgress }));
  return <PhoneListHead className="space-y-4">
    <div {...phoneListFlat} className="flex flex-wrap items-center justify-between gap-3">
      <div {...phoneListFlat} className="flex min-w-0 items-center gap-2.5">
        <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
        <Badge variant="secondary" className="rounded-md tabular-nums max-lg:hidden">{t("count", { count: result.total })}</Badge>
      </div>
      <div data-density="compact" data-list-actions {...phoneListSlot("actions")} className="flex flex-wrap items-center gap-1 lg:gap-2">
        <div className="contents max-lg:hidden">
        <Button variant="outline" asChild className="min-h-11 lg:min-h-9"><Link href={`${root}/drafts`}>{wizard("drafts")}</Link></Button>
        {canStart && <Button asChild className="min-h-11 lg:min-h-9"><Link href={`${root}/new`}>{wizard("newCampaign")}</Link></Button>}
        </div>
        <PhoneLinksSheet title={t("phoneTitle")} label={t("moreActions")} links={[{ id: "drafts", label: wizard("drafts"), href: `${root}/drafts` }]} />
        <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")} className="lg:hidden [[data-unified-phone]_&]:hidden" data-campaigns-more=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem asChild className="min-h-11"><Link href={`${root}/drafts`}><FileText aria-hidden="true" />{wizard("drafts")}</Link></DropdownMenuItem>
          </DropdownMenuContent></DropdownMenu>
        {canStart && <PhoneRoundButton asChild label={wizard("newCampaign")} data-list-add className="lg:hidden"><Link href={`${root}/new`}><Plus aria-hidden="true" className="size-5" /></Link></PhoneRoundButton>}
      </div>
    </div>
    <CampaignPhoneList create={canStart ? { href: `${root}/new`, label: wizard("newCampaign") } : null} rows={phoneRows} root={root} total={result.total} completed={completed} archived={archived} />
    {pager(result, archived ? "&status=archived" : completed ? "&status=completed" : "")}
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground [[data-unified-phone]_&]:max-lg:hidden"><LockKeyhole className="size-3.5" aria-hidden="true" />{t("private")}</p>
  </PhoneListHead>;
}
