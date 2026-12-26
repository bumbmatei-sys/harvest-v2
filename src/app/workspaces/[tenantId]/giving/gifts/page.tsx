import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { listCampaignNames } from "@/server/campaigns";
import { fundraisingEnabled, listFundraising } from "@/server/fundraising";
import { listMinistryLedger } from "@/server/ministry-ledger";
import { giftTotals } from "@/server/giving-people";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import type { LedgerPage } from "@/lib/ministry-ledger";
import { AccessState } from "@/components/access-state";
import { GiftsScreen } from "@/components/giving/gifts-screen";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { title: (await getTranslations("ManualGiving"))("title") }; }

// Operations > Giving > Gifts (manual giving, founder 10 Dec 2026): owners and admins (giving:record), like the ledger it reads; everyone else gets the
// access state. Off wherever fundraising is off (production included).
export default async function GiftsPage({ params }: { params: Promise<{ tenantId: string }> }) {
  if (!fundraisingEnabled()) notFound();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, user, tenantId).catch(denied);
  if (!workspace || !can(workspace.role, "giving:record")) return <AccessState />;
  const initial = await listMinistryLedger(db, user, tenantId, { type: "income" }).catch(denied) as LedgerPage | null;
  if (!initial) return <AccessState />;
  const totals = await giftTotals(db, user, tenantId);
  const campaigns = can(workspace.role, "campaigns:read") ? await listCampaignNames(db, user, tenantId).catch(denied) ?? [] : [];
  const fundraising = can(workspace.role, "fundraising:read") ? await listFundraising(db, user, tenantId).catch(denied) ?? [] : [];
  return <GiftsScreen canSeeGivers={can(workspace.role, "giving:read_donors")} totals={totals} tenantId={tenantId} initial={initial} campaigns={campaigns.map(({ id, name, archivedAt }) => ({ id, name, archived: archivedAt !== null }))}
    fundraising={fundraising.map((row) => ({ id: row.id, title: row.title }))} />;
}
