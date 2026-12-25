"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Ellipsis, Flag } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { AccentIcon } from "@/components/accent-icon";
import { CampaignCoverPlaceholder } from "@/components/campaigns/campaign-type-art";
import { useRequest } from "@/hooks/use-request";
import { draftActions } from "@/lib/campaign-wizard-form";
import type { campaignTypes } from "@/lib/campaigns";

export type DraftRow = { id: string; createdBy: string; name: string | null; type: typeof campaignTypes[number] | null; currentStep: number; version: number; updatedAt: string };

/**
 * Drafts, both kinds in one list: unfinished new projects (their own, or every one in the ministry for an owner or admin), which open the wizard, and
 * projects still in Planning, which open the project. Discarding asks first and closes the unfinished one; it never deletes the row.
 */
export type PlanningProject = { id: string; name: string; type: typeof campaignTypes[number] };

export function DraftsList({ tenantId, rows, projects, viewerId, role, creators, canStart }: {
  tenantId: string; rows: DraftRow[]; /** Projects already made that are still being planned. */ projects: PlanningProject[]; viewerId: string; role: string; creators: Record<string, string>; canStart: boolean;
}) {
  const statuses = useTranslations("Campaigns.statuses"), t = useTranslations("CampaignWizard"), types = useTranslations("CampaignWizard.types"), format = useFormatter(), request = useRequest(), router = useRouter();
  const [pending, setPending] = useState<DraftRow | null>(null), [notice, setNotice] = useState(""), [error, setError] = useState("");
  const root = `/workspaces/${tenantId}/campaigns`;
  async function discard(row: DraftRow) {
    const result = await request(`/api${root}/drafts/${row.id}/discard`, { method: "POST", body: { version: row.version } });
    if (!result.ok) { if (result.status === 409) { setPending(null); setError(result.error); router.refresh(); return; } return result.error; }
    setPending(null); setError(""); setNotice(t("discarded")); router.refresh();
  }
  return <div className="space-y-4">
    {notice && <Alert role="status"><AlertDescription>{notice}</AlertDescription></Alert>}
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {rows.length || projects.length ? <ItemGroup aria-label={t("draftsTitle")} className="gap-2">
      {rows.map((row) => {
        const actions = draftActions(row, viewerId, role), by = row.createdBy === viewerId ? t("you") : (creators[row.createdBy] || t("aMember"));
        return <div key={row.id} role="listitem" className="relative flex flex-wrap items-center gap-2">
          <Item variant="outline" asChild className="min-w-0 flex-1 basis-72">
            <Link href={`${root}/drafts/${row.id}`} className={actions.discard ? "bg-card max-lg:pe-14" : "bg-card"}>
              {/* Drafts have no cover yet: the type's artwork stands in; a draft without a type shows a neutral mark. */}
              <ItemMedia className="max-sm:hidden">{row.type ? <CampaignCoverPlaceholder type={row.type} className="aspect-[4/3] w-20 rounded-md" /> : <AccentIcon icon={Flag} size="lg" className="h-15 w-20 rounded-md" />}</ItemMedia>
              <ItemContent className="min-w-0"><ItemTitle className="max-w-full break-words">{row.name?.trim() || t("untitled")}</ItemTitle>
                <ItemDescription className="line-clamp-none">{[row.type ? types(`${row.type}.label`) : null, t("startedBy", { name: by }), t("updated", { when: format.dateTime(new Date(row.updatedAt), { dateStyle: "medium", timeZone: "UTC" }) })].filter(Boolean).join(" · ")}</ItemDescription></ItemContent>
              <span className="text-sm font-medium max-lg:sr-only">{actions.edit ? t("continue") : t("view")}</span><ChevronRight className="size-4 shrink-0 text-muted-foreground max-lg:hidden" aria-hidden="true" />
            </Link>
          </Item>
          {actions.discard && <>
            <Button variant="outline" className="min-h-11 max-lg:hidden" onClick={() => setPending(row)} aria-label={t("discardNamed", { name: row.name?.trim() || t("untitled") })}>{t("discard")}</Button>
            {/* Below a computer's width the card carries its own •••, so no button stands loose under it. */}
            <div className="absolute end-1 top-1 lg:hidden"><DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" data-round="" className="size-11 rounded-full" aria-label={t("moreNamed", { name: row.name?.trim() || t("untitled") })} data-draft-more=""><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52"><DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => setPending(row)}>{t("discard")}</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div>
          </>}
        </div>;
      })}
      {projects.map((project) => <div key={project.id} role="listitem" className="flex" data-planning-project={project.name}>
        <Item variant="outline" asChild className="min-w-0 flex-1">
          <Link href={`${root}/${project.id}`} className="bg-card">
            <ItemMedia className="max-sm:hidden"><CampaignCoverPlaceholder type={project.type} className="aspect-[4/3] w-20 rounded-md" /></ItemMedia>
            <ItemContent className="min-w-0"><ItemTitle className="max-w-full break-words">{project.name}</ItemTitle><ItemDescription>{types(`${project.type}.label`)}</ItemDescription></ItemContent>
            <Badge variant="secondary">{statuses("draft")}</Badge><ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        </Item>
      </div>)}
    </ItemGroup> : <Empty className="py-16">
      <EmptyHeader><EmptyMedia><AccentIcon icon={Flag} accent="primary" size="lg" /></EmptyMedia><EmptyTitle><h2>{t("draftsEmpty")}</h2></EmptyTitle><EmptyDescription>{t("draftsEmptyDescription")}</EmptyDescription></EmptyHeader>
      {canStart && <EmptyContent><Button asChild data-round="" className="min-h-11 max-lg:rounded-full max-lg:px-5"><Link href={`${root}/new`}>{t("newCampaign")}</Link></Button></EmptyContent>}
    </Empty>}
    <ConfirmDialog tone="destructive" open={pending !== null} onOpenChange={(open) => { if (!open) setPending(null); }} title={t("discardTitle")} description={t("discardBody")}
      cancelLabel={t("discardCancel")} confirmLabel={t("discardConfirm")} onConfirm={() => pending ? discard(pending) : undefined} />
  </div>;
}
