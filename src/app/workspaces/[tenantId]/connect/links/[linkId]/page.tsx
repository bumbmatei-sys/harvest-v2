/** Harvest-owned composition of approved kit-derived parts, no new kit code: QrImage (the download renderer), and LinkDetail (the address, the actions, the page and detail rows). Layout: docs/plans/connect-qr-links.md (founder, 13 Dec). Notes: docs/ui-sources.md. */
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { getMinistryConnectLink } from "@/server/connect-ministry";
import { landingJoinCounts } from "@/server/connect-landing";
import { pageSession } from "@/server/page-session";
import { AccessError, can } from "@/server/permissions";
import { getWorkspace } from "@/server/workspaces";
import { uuidInput } from "@/lib/contact-input";
import { linkTone } from "@/lib/connect-ministry-ui";
import { connectExportLink } from "@/lib/site-address";
import { AccessState } from "@/components/access-state";
import { linkView } from "@/components/connect-admin/link-view";
import { LinkDetail } from "@/components/connect-admin/link-detail-actions";
import { QrImage } from "@/components/connect-admin/qr-image";
import { StatusBadge } from "@/components/status-badge";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("ConnectMinistry"))("detailTitle") };
}

/**
 * One link from the ministry-wide list: the QR card with its name, status, short address and one main button by state (Publish, Share or Publish again),
 * the page it opens, and its details. Pause, the end date, a new code and retiring are under More. From 1024px the card is the left column. Organizers
 * only (the per-campaign read's rule). Scan counts are left out: scans are not stored per link.
 */
export default async function ConnectLinkDetailPage({ params }: { params: Promise<{ tenantId: string; linkId: string }> }) {
  const t = await getTranslations("ConnectMinistry"), links = await getTranslations("ConnectLinks");
  const session = await pageSession(), { tenantId, linkId } = await params;
  if (!uuidInput.safeParse(tenantId).success || !uuidInput.safeParse(linkId).success) return <AccessState />;
  const db = getDb(), denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const [data, workspace] = await Promise.all([getMinistryConnectLink(db, session.user.id, tenantId, linkId).catch(denied), getWorkspace(db, session.user.id, tenantId).catch(denied)]);
  if (!data || !workspace) return <AccessState />;
  const { link, campaign, brandTheme } = data, view = linkView(link, "standard", brandTheme), name = link.label ?? link.publicTitle ?? t("untitled");
  const joins = can(workspace.role, "connect:publish") ? await landingJoinCounts(db, session.user.id, tenantId, campaign.id).catch(() => ({} as Record<string, number | null>)) : {};
  const root = `/workspaces/${tenantId}/campaigns/${campaign.id}/connect`, api = `/api/workspaces/${tenantId}/campaigns/${campaign.id}/connect/links`;
  const checks = [
    { key: "checkCampaign" as const, state: "pass" as const },
    link.formVersionId ? { key: "checkForm" as const, state: link.formStatus === "published" ? "pass" as const : "fail" as const } : { key: "checkNoForm" as const, state: "info" as const },
    link.publicTitle ? { key: "checkTitle" as const, state: "pass" as const } : { key: "checkNoTitle" as const, state: "info" as const },
    { key: "checkResponses" as const, state: "info" as const },
  ];
  const formText = link.formVersionId ? (link.formStatus === "retired" ? links("formRetired", { version: link.formVersion ?? 0 }) : links("formValue", { name: link.formName ?? "", version: link.formVersion ?? 0 })) : links("noForm");
  const count = link.id in joins ? (joins[link.id] === null ? links("communityJoinsFew") : links("communityJoins", { count: joins[link.id] ?? 0 })) : null;
  const back = "?from=link";
  return <LinkDetail endpoint={`${api}/${link.id}/actions`} download={connectExportLink(tenantId, campaign.id, link.id)} presentHref={`${root}/${link.id}/present${back}`}
    editHref={`${root}/${link.id}/landing${back}`} previewHref={`${root}/${link.id}/preview${back}`} url={view.urls.short} display={view.urls.shortDisplay} status={view.status}
    publicCode={link.publicCode} expiresAt={link.expiresAt ? link.expiresAt.toISOString() : null} checks={checks} canPublish={can(workspace.role, "connect:publish")}
    campaign={{ name: campaign.name, href: root }} joins={count}
    form={{ text: formText, href: link.formId && can(workspace.role, "crm:forms_manage") ? `/workspaces/${tenantId}/crm/forms/${link.formId}` : null }}>
    <h1 className="sr-only">{name}</h1>
    <QrImage {...view.qr} label={links("qrAlt", { url: view.urls.shortDisplay })} className="size-48 rounded-xl border" />
    <div className="flex flex-wrap items-center justify-center gap-2"><p className="break-words text-lg font-semibold" aria-hidden="true">{name}</p>
      <StatusBadge tone={linkTone(view.status)} label={links(`statuses.${view.status}`)} dot /></div>
  </LinkDetail>;
}
