import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PhoneLinksSheet } from "@/components/phone-nav/phone-links-sheet";
import { getTranslations } from "next-intl/server";
import { ChevronRight, Ellipsis, FileText, Flag, LockKeyhole, Plus } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { listCampaigns } from "@/server/campaigns";
import { getWorkspace } from "@/server/workspaces";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { campaignPage } from "@/lib/campaigns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AccentIcon } from "@/components/accent-icon";
import { CampaignCoverPlaceholder } from "@/components/campaigns/campaign-type-art";
import { SidePaneButton } from "@/components/side-pane/side-pane-context";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ChipRow } from "@/components/discover/discover-chips";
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
  const t = await getTranslations("Campaigns"), project = await getTranslations("CampaignProject"), wizard = await getTranslations("CampaignWizard"), session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) notFound();
  const query = await searchParams, completed = query.status === "completed", planning = query.status === "planning", archived = query.status === "archived";
  const page = campaignPage.safeParse(query.page);
  const read = (options: { completed?: boolean; ongoing?: boolean; planning?: boolean; archived?: boolean }) => listCampaigns(getDb(), session.user.id, tenantId, page.success ? page.data : 1, options)
    .catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  // The phone All leaves ended campaigns out (they are under Completed); desktop, with no Completed view, still lists them.
  const [result, phone] = await Promise.all([read({ completed, archived }), completed || archived ? null : read({ ongoing: true, planning })]);
  const shown = phone ?? result;
  if (!result || !shown) notFound();
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  const canStart = workspace ? can(workspace.role, "campaigns:write") : false;
  const root = `/workspaces/${tenantId}/campaigns`;
  // Phones (Harvest Mobile M6, founder approval 10 Dec 2026): the phone list header (search with + and More, chips by status, count) and campaign cards;
  // desktop is unchanged. `progress` joins each row once the list sends it (the card hides the bar until then).
  const pager = (data: { total: number; page: number; pageSize: number }, suffix = "") => (data.total > data.pageSize || data.page > 1) && <Pagination aria-label={t("title")}><PaginationContent>
    {data.page > 1 && <PaginationItem><Button variant="outline" className="h-11 lg:h-9" asChild><Link href={`${root}?page=${data.page - 1}${suffix}`}>{t("previous")}</Link></Button></PaginationItem>}
    <PaginationItem><span className="px-3 text-sm text-muted-foreground">{t("page", { page: data.page })}</span></PaginationItem>
    {data.page * data.pageSize < data.total && <PaginationItem><Button variant="outline" className="h-11 lg:h-9" asChild><Link href={`${root}?page=${data.page + 1}${suffix}`}>{t("next")}</Link></Button></PaginationItem>}
  </PaginationContent></Pagination>;
  const phoneRows = shown.campaigns.map((campaign) => ({ id: campaign.id, name: campaign.name, type: campaign.type, status: campaign.status, mission: campaign.mission, endDate: campaign.endDate, tasks: campaign.tasks,
    progress: (campaign as { progress?: { done: number; total: number } | null }).progress ?? null }));
  return <PhoneListHead className="space-y-4">
    <div {...phoneListFlat} className="flex flex-wrap items-start justify-between gap-3">
      <div {...phoneListFlat}><h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1><p className="mt-1 text-sm text-muted-foreground max-lg:hidden">{t("description")}</p></div>
      <div data-density="compact" data-list-actions {...phoneListSlot("actions")} className="flex flex-wrap items-center gap-1 lg:gap-2">
        <div className="contents max-lg:hidden">
        <Badge variant="secondary">{t("count", { count: result.total })}</Badge>
        {canStart && <Button variant="outline" asChild className="min-h-11"><Link href={`${root}/drafts`}>{wizard("drafts")}</Link></Button>}
        {canStart && <Button asChild className="min-h-11"><Link href={`${root}/new`}>{wizard("newCampaign")}</Link></Button>}
        </div>
        {canStart && <PhoneLinksSheet title={t("phoneTitle")} label={t("moreActions")} links={[{ id: "planning", label: t("statuses.draft"), href: `${root}?status=planning` }, { id: "drafts", label: wizard("drafts"), href: `${root}/drafts` }]} />}
        {canStart && <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")} className="lg:hidden [[data-unified-phone]_&]:hidden" data-campaigns-more=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem asChild className="min-h-11"><Link href={`${root}/drafts`}><FileText aria-hidden="true" />{wizard("drafts")}</Link></DropdownMenuItem>
          </DropdownMenuContent></DropdownMenu>}
        {canStart && <PhoneRoundButton asChild label={wizard("newCampaign")} data-list-add className="lg:hidden"><Link href={`${root}/new`}><Plus aria-hidden="true" className="size-5" /></Link></PhoneRoundButton>}
      </div>
    </div>
    <CampaignPhoneList rows={phoneRows} root={root} total={shown.total} completed={completed} archived={archived} planning={planning} />
    <div className="space-y-4 phone-list:hidden">
    {/* Where an archived project is found again from 1024px; a phone has it under Completed. */}
    <ChipRow label={t("statusTabs")} labelHidden className="mx-0 px-0 max-lg:hidden" chips={[{ id: "all", label: t("all"), active: !archived, href: root }, { id: "archived", label: project("archived"), active: archived, href: `${root}?status=archived` }]} />
    {result.campaigns.length ? <ItemGroup aria-label={t("title")} className="gap-2">
      {result.campaigns.map((campaign) => <div key={campaign.id} role="listitem" className="flex items-center gap-1"><Item variant="outline" asChild>
        <Link href={`${root}/${campaign.id}`} className="min-w-0 flex-1 bg-card">
          <ItemMedia className="max-sm:hidden"><CampaignCoverPlaceholder type={campaign.type} className="aspect-[4/3] w-20 rounded-md" /></ItemMedia>
          <ItemContent className="min-w-0"><ItemTitle className="max-w-full break-words">{campaign.name}</ItemTitle>
            <ItemDescription>{t(`types.${campaign.type}`)}</ItemDescription></ItemContent>
          <Badge variant="secondary">{archived ? project("archived") : t(`statuses.${campaign.status}`)}</Badge><ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
      </Item>
        {/* Phase 0 S5: the campaign summary in the shared side pane, beside the list. */}
        <SidePaneButton target={{ view: "campaign", id: campaign.id }} name={campaign.name} /></div>)}
    </ItemGroup> : <Empty className="border border-solid bg-card py-16">
      <EmptyHeader><EmptyMedia><AccentIcon icon={Flag} accent="primary" size="lg" /></EmptyMedia>
        <EmptyTitle><h2>{t(result.total ? "emptyPage" : archived ? "emptyArchived" : completed ? "emptyCompleted" : "emptyTitle")}</h2></EmptyTitle>{!archived && !completed && <EmptyDescription>{t("emptyDescription")}</EmptyDescription>}
      </EmptyHeader>
    </Empty>}
    </div>
    {phone ? <><div className="phone-list:hidden">{pager(result)}</div><div className="hidden phone-list:block">{pager(shown, planning ? "&status=planning" : "")}</div></> : pager(result, archived ? "&status=archived" : "&status=completed")}
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground [[data-unified-phone]_&]:max-lg:hidden"><LockKeyhole className="size-3.5" aria-hidden="true" />{t("private")}</p>
  </PhoneListHead>;
}
