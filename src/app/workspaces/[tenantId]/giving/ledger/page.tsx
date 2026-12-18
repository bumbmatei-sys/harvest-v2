import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { listCampaigns } from "@/server/campaigns";
import { getCampaignBudget } from "@/server/campaign-budget";
import { getMoneyTransactions } from "@/server/campaign-money";
import { fundraisingEnabled } from "@/server/fundraising";
import { AccessError } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { can } from "@/lib/permissions";
import { AccessState } from "@/components/access-state";
import { FullLedger } from "./full-ledger";
import { MoneyScreen, type MoneyData, type MoneyProject } from "@/components/money/money-screen";

export const dynamic = "force-dynamic";
export async function generateMetadata({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const full = (await searchParams).view === "all";
  return { title: full ? (await getTranslations("Ledger"))("title") : (await getTranslations("Money"))("pageTitle") };
}

// Finance and Project budget (founder mockup docs/design/money/money-reference.html): one screen, two views of the same project ledger. Off wherever fundraising
// is off (production included). Owners and admins see and record gifts and expenses; other campaign readers see plan, spent and remaining.
export default async function MoneyPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ tab?: string; project?: string; campaign?: string; record?: string; view?: string }> }) {
  if (!fundraisingEnabled()) notFound();
  const session = await pageSession(), { tenantId } = await params, query = await searchParams;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  // The earlier Income and expenses screen (table, charts, filters, export) stays reachable from the Finance tab's More sheet.
  if (query.view === "all") return <FullLedger tenantId={tenantId} />;
  const db = getDb(), user = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const [workspace, first] = await Promise.all([getWorkspace(db, user, tenantId).catch(denied), listCampaigns(db, user, tenantId, 1).catch(denied)]);
  if (!workspace || !first) return <AccessState />;
  let projects: MoneyProject[] = first.campaigns.map((campaign) => ({ id: campaign.id, name: campaign.name }));
  for (let page = 2; page <= 5 && projects.length < first.total; page++) {
    const next = await listCampaigns(db, user, tenantId, page).catch(denied);
    if (!next?.campaigns.length) break;
    projects = projects.concat(next.campaigns.map((campaign) => ({ id: campaign.id, name: campaign.name })));
  }
  const initialId = projects.find((project) => project.id === (query.project ?? query.campaign))?.id ?? projects[0]?.id ?? "";
  let initialData: MoneyData | null = null;
  if (initialId) {
    const view = await getCampaignBudget(db, user, tenantId, initialId).catch(denied);
    if (!view) return <AccessState />;
    const transactions = view.manage ? (await getMoneyTransactions(db, user, tenantId, initialId).catch(denied))?.transactions ?? null : null;
    initialData = { view, transactions };
  }
  const name = session.user.name?.trim() || session.user.email || "";
  return <MoneyScreen tenantId={tenantId} projects={projects} initialId={initialId} initialTab={query.tab === "budget" ? "budget" : "finance"}
    initialData={initialData ?? { view: { raisedCents: null, currency: null, manage: false, lines: [], categories: [], totals: { plannedCents: "0", spentCents: "0", remainingCents: "0", expenseCount: 0 }, expenses: null }, transactions: null }}
    initial={name.slice(0, 1).toUpperCase()} today={new Date().toISOString().slice(0, 10)} canExport={can(workspace.role, "giving:record")} initialRecord={query.record === "gift" || query.record === "expense" ? query.record : null} />;
}
