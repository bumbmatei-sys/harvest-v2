import { and, count, desc, eq, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { auditLogs, campaignReportMoney, campaignReports, campaigns, users } from "../db/schema";
import { reportAction, suppressed, type CampaignReportView, type ReportFigures, type ReportView } from "../lib/campaign-report";
import { uuidInput } from "../lib/contact-input";
import { message } from "../i18n/messages";
import { budgetSummaryOf } from "./campaign-budget";
import { workSummaryOf } from "./campaign-boards";
import { listCampaignEvents } from "./campaign-events";
import { listCampaignTeam } from "./campaign-team";
import { campaignFollowUpCounts } from "./follow-up-cases";
import { campaignIncome } from "./ministry-ledger";
import { AccessError, can } from "./permissions";
import { withTenant } from "./tenancy";

const missing = () => new AccessError(404, message("Campaigns.notFound"));
const stale = () => new AccessError(409, message("CampaignBoards.versionConflict"));
const unless = <T>(value: T) => (error: unknown) => { if (error instanceof AccessError) return value; throw error; };

/** What the other modules let this person count, each under its own permission: nothing here reads a record they could not. */
async function around(db: Database, userId: string, tenant: string, campaign: string) {
  const [events, team, followUp] = await Promise.all([
    listCampaignEvents(db, userId, tenant, campaign).then((view) => view?.events.length ?? null).catch(unless(null)),
    listCampaignTeam(db, userId, tenant, campaign).then((view) => view?.people.length ?? null).catch(unless(null)),
    campaignFollowUpCounts(db, userId, tenant, campaign).then((found) => ({
      opened: suppressed(found.waiting + found.assigned + found.connected + found.closed), connected: suppressed(found.connected) })).catch(unless(null)),
  ]);
  return { events, team, followUp };
}

async function figuresOf(tx: Transaction, tenant: string, campaign: string, other: Awaited<ReturnType<typeof around>>): Promise<ReportFigures> {
  const work = await workSummaryOf(tx, tenant, campaign), budget = await budgetSummaryOf(tx, tenant, campaign);
  return {
    tasks: { done: work.tasks.done, total: work.tasks.total }, milestones: { reached: work.milestones.reached, total: work.milestones.total },
    ...other, budget: budget ? { currency: budget.currency, plannedCents: budget.plannedCents, spentCents: budget.spentCents } : null,
  };
}

async function campaignRow(tx: Transaction, tenant: string, campaign: string) {
  const [row] = await tx.select({ archivedAt: campaigns.archivedAt }).from(campaigns).where(and(eq(campaigns.tenantId, tenant), eq(campaigns.id, campaign)));
  if (!row) throw missing();
  return row;
}
const currencyOf = async (tx: Transaction, tenant: string, campaign: string) => (await budgetSummaryOf(tx, tenant, campaign))?.currency ?? "USD";

/** Finished reports for anyone who reads the project; the one being written only for those who may write it. */
export async function getCampaignReport(db: Database, userId: string, workspace: string, campaignId: string): Promise<CampaignReportView> {
  const tenant = uuidInput.parse(workspace), campaign = uuidInput.parse(campaignId);
  const other = await around(db, userId, tenant, campaign);
  return withTenant(db, userId, tenant, "campaigns:read", async (tx, tenantId, _role, access) => {
    const archived = (await campaignRow(tx, tenantId, campaign)).archivedAt !== null;
    const write = !archived && can(access, "campaigns:write"), money = can(access, "giving:record");
    const rows = await tx.select({ report: campaignReports, finishedByName: users.name }).from(campaignReports).leftJoin(users, eq(users.id, campaignReports.finishedBy))
      .where(and(eq(campaignReports.tenantId, tenantId), eq(campaignReports.campaignId, campaign))).orderBy(desc(campaignReports.version));
    const raisedRows = money ? await tx.select().from(campaignReportMoney).where(eq(campaignReportMoney.tenantId, tenantId)) : [];
    const stored = new Map(raisedRows.map((row) => [row.reportId, { currency: row.currency, raisedCents: row.raisedCents.toString() }]));
    const view = (row: typeof rows[number], figures: ReportFigures, raised: ReportView["raised"]): ReportView => ({
      id: row.report.id, version: row.report.version, status: row.report.status, summary: row.report.summary, revision: row.report.revision,
      finishedAt: row.report.finishedAt?.toISOString() ?? null, finishedByName: row.finishedByName?.trim() || null, figures, raised });
    let open: ReportView | null = null;
    const current = rows.find((row) => row.report.status !== "finished");
    if (current && write) {
      const currency = await currencyOf(tx, tenantId, campaign);
      open = view(current, await figuresOf(tx, tenantId, campaign, other), money ? { currency, raisedCents: await campaignIncome(tx, tenantId, campaign, currency) } : null);
    }
    return { open, write, finish: !archived && can(access, "campaigns:activate"),
      finished: rows.filter((row) => row.report.status === "finished").map((row) => view(row, row.report.figures as ReportFigures, stored.get(row.report.id) ?? null)) };
  });
}

/**
 * Start a draft, save it, send it to review, send it back, or finish it (owners and admins). Finishing keeps the figures counted at that moment;
 * the report never changes afterwards.
 */
export async function changeCampaignReport(db: Database, userId: string, workspace: string, campaignId: string, raw: unknown) {
  const tenant = uuidInput.parse(workspace), campaign = uuidInput.parse(campaignId), input = reportAction.parse(raw);
  const other = input.action === "finish" ? await around(db, userId, tenant, campaign) : null;
  await withTenant(db, userId, tenant, input.action === "finish" ? "campaigns:activate" : "campaigns:write", async (tx, tenantId) => {
    if ((await campaignRow(tx, tenantId, campaign)).archivedAt) throw missing();
    // One writer at a time per project, so two starts make one draft.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`report:${campaign}`}, 0))`);
    const where = and(eq(campaignReports.tenantId, tenantId), eq(campaignReports.campaignId, campaign));
    const [current] = await tx.select().from(campaignReports).where(and(where, sql`${campaignReports.status} <> 'finished'`));
    if (input.action === "start") {
      if (current) return;
      const [{ total }] = await tx.select({ total: count() }).from(campaignReports).where(where);
      await tx.insert(campaignReports).values({ tenantId, campaignId: campaign, version: total + 1, createdBy: userId });
    } else {
      const next = { save: current?.status, submit: "review", reopen: "draft", finish: "finished" } as const;
      // The words are changed in the draft; a report in review is finished as read, or sent back.
      if (!current || current.revision !== input.revision || (input.action === "finish" ? current.status !== "review" : input.action === "reopen" ? current.status !== "review" : current.status !== "draft")) throw stale();
      const summary = current.status === "draft" && input.summary !== undefined ? input.summary : current.summary;
      const finishing = input.action === "finish";
      if (finishing) {
        const figures = await figuresOf(tx, tenantId, campaign, other!), currency = await currencyOf(tx, tenantId, campaign);
        await tx.insert(campaignReportMoney).values({ tenantId, reportId: current.id, currency, raisedCents: BigInt(await campaignIncome(tx, tenantId, campaign, currency)) });
        await tx.update(campaignReports).set({ status: "finished", figures, summary, revision: current.revision + 1, finishedBy: userId, finishedAt: new Date(), updatedAt: new Date() })
          .where(and(where, eq(campaignReports.id, current.id)));
      } else {
        await tx.update(campaignReports).set({ status: next[input.action], summary, revision: current.revision + 1, updatedAt: new Date() }).where(and(where, eq(campaignReports.id, current.id)));
      }
      await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: `campaign.report.${input.action}`, targetId: current.id, metadata: { campaign } });
    }
  });
  return getCampaignReport(db, userId, tenant, campaign);
}
