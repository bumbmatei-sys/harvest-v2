/** Harvest-owned composition of approved kit-derived parts, no new kit code: QrImage (the download renderer), CopyLink (profile-block14 address row), detail rows in the list-block4 layout, and LinkDetailActions. Layout: docs/plans/connect-qr-links.md (founder, 13 Dec). Notes: docs/ui-sources.md. */
import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { Eye, PanelsTopLeft } from "lucide-react";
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
import { CopyLink } from "@/components/connect-admin/copy-link";
import { LinkDetailActions } from "@/components/connect-admin/link-detail-actions";
import { linkView } from "@/components/connect-admin/link-view";
import { QrImage } from "@/components/connect-admin/qr-image";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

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
  const t = await getTranslations("ConnectMinistry"), links = await getTranslations("ConnectLinks"), landing = await getTranslations("LandingEditor");
  const session = await pageSession(), { tenantId, linkId } = await params, format = await getFormatter();
  if (!uuidInput.safeParse(tenantId).success || !uuidInput.safeParse(linkId).success) return <AccessState />;
  const db = getDb(), denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const [data, workspace] = await Promise.all([getMinistryConnectLink(db, session.user.id, tenantId, linkId).catch(denied), getWorkspace(db, session.user.id, tenantId).catch(denied)]);
  if (!data || !workspace) return <AccessState />;
  const { link, campaign, brandTheme } = data, view = linkView(link, "standard", brandTheme), name = link.label ?? link.publicTitle ?? t("untitled");
  const joins = can(workspace.role, "connect:publish") ? await landingJoinCounts(db, session.user.id, tenantId, campaign.id).catch(() => ({} as Record<string, number | null>)) : {};
  const root = `/workspaces/${tenantId}/campaigns/${campaign.id}/connect`, api = `/api/workspaces/${tenantId}/campaigns/${campaign.id}/connect/links`;
  const live = link.status !== "archived";
  const checks = [
    { key: "checkCampaign" as const, state: "pass" as const },
    link.formVersionId ? { key: "checkForm" as const, state: link.formStatus === "published" ? "pass" as const : "fail" as const } : { key: "checkNoForm" as const, state: "info" as const },
    link.publicTitle ? { key: "checkTitle" as const, state: "pass" as const } : { key: "checkNoTitle" as const, state: "info" as const },
    { key: "checkResponses" as const, state: "info" as const },
  ];
  const rows: [string, React.ReactNode][] = [
    [t("campaign"), <Link key="campaign" href={root} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline lg:min-h-0">{campaign.name}</Link>],
    [t("form"), link.formVersionId ? (link.formStatus === "retired" ? links("formRetired", { version: link.formVersion ?? 0 }) : links("formLine", { name: link.formName ?? "", version: link.formVersion ?? 0 })) : links("noForm")],
    [t("expires"), link.expiresAt ? format.dateTime(link.expiresAt, { dateStyle: "medium", timeStyle: "short" }) : t("never")],
    ...(link.id in joins ? [[links("joins"), joins[link.id] === null ? links("communityJoinsFew") : links("communityJoins", { count: joins[link.id] ?? 0 })] as [string, React.ReactNode]] : []),
  ];
  const back = "?from=link";
  return <div className="mx-auto w-full max-w-2xl space-y-6 lg:grid lg:max-w-4xl lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0" data-connect-link-detail="">
    <h1 className="sr-only">{name}</h1>
    <Card className="items-center gap-4 rounded-2xl text-center">
      <CardContent className="flex w-full flex-col items-center gap-3">
        <QrImage {...view.qr} label={links("qrAlt", { url: view.urls.shortDisplay })} className="size-48 rounded-xl border" />
        <div className="flex flex-wrap items-center justify-center gap-2"><p className="break-words text-lg font-semibold" aria-hidden="true">{name}</p>
          <StatusBadge tone={linkTone(view.status)} label={links(`statuses.${view.status}`)} dot /></div>
        {live ? <CopyLink value={view.urls.short} display={view.urls.shortDisplay} /> : <code className="break-all font-mono text-sm text-muted-foreground line-through">{view.urls.shortDisplay}</code>}
        {live && <LinkDetailActions endpoint={`${api}/${link.id}/actions`} download={connectExportLink(tenantId, campaign.id, link.id)} presentHref={`${root}/${link.id}/present${back}`}
          url={view.urls.short} display={view.urls.shortDisplay} status={view.status} publicCode={link.publicCode} expiresAt={link.expiresAt ? link.expiresAt.toISOString() : null}
          checks={checks} canPublish={can(workspace.role, "connect:publish")} />}
      </CardContent>
    </Card>
    <div className="min-w-0 space-y-6">
      {live && <section aria-labelledby="link-page" className="space-y-2">
        <h2 id="link-page" className="text-sm font-semibold">{links("pageSection")}</h2>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm" className="min-h-11"><Link href={`${root}/${link.id}/landing${back}`}><PanelsTopLeft aria-hidden="true" />{links("editPage")}</Link></Button>
          <Button asChild variant="outline" size="sm" className="min-h-11"><Link href={`${root}/${link.id}/preview${back}`}><Eye aria-hidden="true" />{links("previewGuest")}</Link></Button>
        </div>
      </section>}
      <section aria-labelledby="link-details" className="space-y-2">
        <h2 id="link-details" className="text-sm font-semibold">{t("details")}</h2>
        <Card className="rounded-2xl py-2"><CardContent className="px-4"><dl className="divide-y">
          {rows.map(([label, value]) => <div key={label} className="flex min-h-11 flex-col justify-center gap-0.5 py-2"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words text-sm">{value}</dd></div>)}
        </dl></CardContent></Card>
      </section>
    </div>
  </div>;
}
