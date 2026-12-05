import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { listCampaigns } from "@/server/campaigns";
import { fundraisingEnabled } from "@/server/fundraising";
import { listMinistryLedger } from "@/server/ministry-ledger";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import type { LedgerPage } from "@/lib/ministry-ledger";
import { AccessState } from "@/components/access-state";
import { LedgerScreen } from "@/components/giving/ledger-screen";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("Ledger"))("title") }; }

// Operations > Giving > Income and expenses: owners and admins (the finance role, giving:record); everyone else gets the access state. Off wherever
// fundraising is off (production included), like the Fundraising page and the ledger API.
export default async function LedgerPage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!fundraisingEnabled()) notFound();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace || !can(workspace.role, "giving:record")) return <AccessState />;
  const initial = await listMinistryLedger(db, user, tenantId, {}).catch(denied) as LedgerPage | null;
  if (!initial) return <AccessState />;
  // Campaign names only for viewers who may read campaigns; otherwise the list shows no campaign label.
  const campaigns = can(workspace.role, "campaigns:read") ? (await listCampaigns(db, user, tenantId).catch(denied))?.campaigns ?? [] : [];
  return <LedgerScreen tenantId={tenantId} initial={initial} campaigns={campaigns.map((campaign) => ({ id: campaign.id, name: campaign.name }))} />;
}
