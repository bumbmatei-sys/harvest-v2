import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { listMinistryConnectResponses } from "@/server/connect-ministry";
import { pageSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { responseChips, type ResponseChip } from "@/lib/connect-ministry-ui";
import { AccessState } from "@/components/access-state";
import { MinistryResponses } from "@/components/connect-admin/ministry-responses";
import { PhoneListHead, phoneListFlat } from "@/components/phone-nav/phone-list-head";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("ConnectMinistry"))("responsesPageTitle") };
}

/** Connect > Responses (M4b): response metadata across every campaign. Owners and admins only, as the audited read decides; everyone else sees the access state. */
export default async function ConnectResponsesPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ status?: string | string[] }> }) {
  const t = await getTranslations("ConnectMinistry"), session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const raw = (await searchParams).status, chip: ResponseChip = typeof raw === "string" && (responseChips as readonly string[]).includes(raw) ? raw as ResponseChip : "all";
  const data = await listMinistryConnectResponses(getDb(), session.user.id, tenantId, chip === "all" ? {} : { status: chip as "pending" | "associated" })
    .catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!data) return <AccessState />;
  return <PhoneListHead className="min-w-0 space-y-6">
    <div {...phoneListFlat}><h1 className="text-page-title font-semibold tracking-tight">{t("responsesTitle")}</h1></div>
    <MinistryResponses key={chip} tenantId={tenantId} chip={chip} nextCursor={data.nextCursor} initial={data.items.map((item) => ({ ...item, submittedAt: item.submittedAt.toISOString(),
      expiresAt: item.expiresAt?.toISOString() ?? null, campaignName: item.campaignName ?? null }))} />
  </PhoneListHead>;
}
