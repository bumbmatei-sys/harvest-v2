import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Flag } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { getDraft } from "@/server/campaign-wizard";
import { listWizardMembers } from "@/server/campaign-wizard-members";
import { AccessError } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { Button } from "@/components/ui/button";
import { AccentIcon } from "@/components/accent-icon";
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { CampaignWizard } from "@/components/campaigns/campaign-wizard";
import type { DraftView } from "@/lib/campaign-wizard-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("CampaignWizard"))("pageTitle") };
}

export default async function CampaignDraftPage({ params }: { params: Promise<{ tenantId: string; draftId: string }> }) {
  const t = await getTranslations("CampaignWizard"), session = await pageSession(), { tenantId, draftId } = await params;
  if (!uuidInput.safeParse(tenantId).success || !uuidInput.safeParse(draftId).success) notFound();
  const db = getDb(), denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  // The ministry, the draft and the people list start together (U01-06, was three trips in a row). Each read runs its own access-checked
  // transaction, so a person who may not read the ministry or the draft gets nothing from that read, and the page shows nothing from it either.
  const [workspace, draft, people] = await Promise.all([
    getWorkspace(db, session.user.id, tenantId).catch(denied),
    getDraft(db, session.user.id, tenantId, draftId).catch(denied),
    listWizardMembers(db, session.user.id, tenantId).catch(denied),
  ]);
  if (!workspace || !draft) notFound();
  const root = `/workspaces/${tenantId}/campaigns`;
  if (draft.status !== "draft") {
    // A finished draft is a campaign; a discarded one is closed. Neither is edited again.
    return <Empty className="border border-solid bg-card py-16"><EmptyHeader><EmptyMedia><AccentIcon icon={Flag} accent={draft.status === "finished" ? "support-2" : null} size="lg" /></EmptyMedia>
      <EmptyTitle><h1>{t(draft.status === "finished" ? "closed.finished" : "closed.discarded")}</h1></EmptyTitle></EmptyHeader>
      <EmptyContent><Button asChild className="min-h-11"><Link href={draft.status === "finished" && draft.campaignId ? `${root}/${draft.campaignId}` : `${root}/drafts`}>{draft.status === "finished" ? t("openCampaign") : t("draftBack")}</Link></Button></EmptyContent></Empty>;
  }
  const manager = workspace.role === "owner" || workspace.role === "admin";
  return <CampaignWizard tenantId={tenantId} canDiscard={draft.createdBy === session.user.id || manager} listHref={`${root}/drafts`} people={people ?? []}
    initial={JSON.parse(JSON.stringify(draft)) as DraftView} />;
}
