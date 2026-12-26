import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { listCampaignNames } from "@/server/campaigns";
import { fundraisingEnabled } from "@/server/fundraising";
import { listMinistryLedger } from "@/server/ministry-ledger";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import type { LedgerPage } from "@/lib/ministry-ledger";
import { AccessState } from "@/components/access-state";
import { LedgerScreen } from "@/components/giving/ledger-screen";

// Operations > Giving > Income and expenses: owners and admins (the finance role, giving:record); everyone else gets the access state. Off wherever
// fundraising is off (production included), like the Fundraising page and the ledger API.
export async function FullLedger({ tenantId }: { tenantId: string }) {
  if (!fundraisingEnabled()) notFound();
  const session = await pageSession();
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  // Speed (Phase 8, 14 Dec): the three reads start together. Each runs its own access-checked transaction with the same permission the page
  // checks (the ledger giving:record, the campaign list campaigns:read), so a reader without it gets nothing from that read, as before.
  const [workspace, ledger, campaignList] = await Promise.all([getWorkspace(db, user, tenantId).catch(denied),
    listMinistryLedger(db, user, tenantId, {}).catch(denied), listCampaignNames(db, user, tenantId).catch(denied)]);
  if (!workspace || !can(workspace.role, "giving:record")) return <AccessState />;
  const initial = ledger as LedgerPage | null;
  if (!initial) return <AccessState />;
  // Campaign names only for viewers who may read campaigns; otherwise the list shows no campaign label.
  const campaigns = can(workspace.role, "campaigns:read") ? campaignList ?? [] : [];
  return <LedgerScreen tenantId={tenantId} initial={initial} campaigns={campaigns.map(({ id, name, archivedAt }) => ({ id, name, archived: archivedAt !== null }))} canCreateProject={can(workspace.role, "campaigns:write")} />;
}
