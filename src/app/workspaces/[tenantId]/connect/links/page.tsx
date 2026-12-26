import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { listMinistryConnectLinks } from "@/server/connect-ministry";
import { pageSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { appOrigin } from "@/lib/site-address";
import { AccessState } from "@/components/access-state";
import { CreateLinkDialog } from "@/components/connect-admin/create-link-dialog";
import { MinistryLinks } from "@/components/connect-admin/ministry-links";
import { linkChips, type LinkChip } from "@/lib/connect-ministry-ui";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("ConnectMinistry"))("linksPageTitle") };
}

/** Connect > QR & links (M4b): every QR code and link across the ministry's campaigns. Same reader rule as each campaign's links (campaigns:read). */
export default async function ConnectLinksListPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ status?: string | string[] }> }) {
  const t = await getTranslations("ConnectMinistry"), session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const raw = (await searchParams).status, chip: LinkChip = typeof raw === "string" && (linkChips as readonly string[]).includes(raw) ? raw as LinkChip : "all";
  const data = await listMinistryConnectLinks(getDb(), session.user.id, tenantId, chip === "all" ? {} : { status: chip })
    .catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!data) return <AccessState />;
  const newLink = (phoneTrigger: boolean) => data.permissions.manage
    ? <CreateLinkDialog endpoint={{ tenantId }} campaigns={data.campaigns} formVersions={data.formVersions} canNewForm={data.permissions.publish} phoneTrigger={phoneTrigger} /> : undefined;
  // With no link yet, the empty screen's own button is the one way to make the first; after that it sits in the header (the round plus on a phone).
  const none = data.total === 0 && chip === "all", create = newLink(true);
  return <PhoneListHead className="min-w-0 space-y-6">
    <div {...phoneListFlat} className="flex flex-wrap items-end justify-between gap-3">
      <div {...phoneListFlat} className="min-w-0">
        <h1 className="text-page-title font-semibold tracking-tight">{t("linksTitle")}</h1></div>
      {/* With no link yet, the empty screen's own button is the one way to make the first. */}
      {create && !none && <div data-density="compact" data-list-actions {...phoneListSlot("actions")} className="flex shrink-0 items-center gap-1 lg:gap-2"><PhoneMoreSheet title={t("linksTitle")} />{create}</div>}
    </div>
    <MinistryLinks key={chip} tenantId={tenantId} origin={appOrigin()} chip={chip} total={data.total} nextCursor={data.nextCursor} canOpen={data.permissions.manage} create={none ? newLink(false) : undefined}
      initial={data.items.map((item) => ({ id: item.id, campaignId: item.campaignId, campaignName: item.campaignName, label: item.label, publicTitle: item.publicTitle,
        status: item.status, shortCode: item.shortCode, expiresAt: item.expiresAt?.toISOString() ?? null, createdAt: item.createdAt.toISOString(),
        formName: item.formName, formVersion: item.formVersion }))} />
  </PhoneListHead>;
}
