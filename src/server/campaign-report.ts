import { and, desc, eq, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { auditLogs, campaignReportMoney, campaignReports, campaigns, users, workspaceMembers } from "../db/schema";
import { reportAction, suppressed, type CampaignReportView, type ReportFigures, type ReportView } from "../lib/campaign-report";
import { uuidInput } from "../lib/contact-input";
import { message } from "../i18n/messages";
import { budgetSummaryOf } from "./campaign-budget";
import { workSummaryOf } from "./campaign-boards";
import { listCampaignEvents } from "./campaign-events";
import { projectFilesOf } from "./campaign-links";
import { listCampaignTeam } from "./campaign-team";
import { campaignFollowUpCounts } from "./follow-up-cases";
import { campaignIncomeByCurrency } from "./ministry-ledger";
import { AccessError, can, type Permission } from "./permissions";
import { withTenant } from "./tenancy";

const missing = () => new AccessError(404, message("Campaigns.notFound"));
const stale = () => new AccessError(409, message("CampaignBoards.versionConflict"));
const unless = <T>(value: T) => (error: unknown) => { if (error instanceof AccessError) return value; throw error; };

/** What the other modules let this person count, each under its own permission. `refused` says what an AccessError leaves out. */
async function around(db: Database, userId: string, tenant: string, campaign: string, refused: (error: unknown) => null = unless(null)) {
  const [events, team, followUp] = await Promise.all([
    listCampaignEvents(db, userId, tenant, campaign).then((view) => view?.events.length ?? null).catch(refused),
    listCampaignTeam(db, userId, tenant, campaign).then((view) => view?.people.length ?? null).catch(refused),
    campaignFollowUpCounts(db, userId, tenant, campaign).then((found) => ({
      opened: suppressed(found.waiting + found.assigned + found.connected + found.closed), connected: suppressed(found.connected) })).catch(refused),
  ]);
  return { events, team, followUp };
}
const may = (db: Database, userId: string, tenant: string, permission: Permission) =>
  withTenant(db, userId, tenant, permission, async () => true).catch(unless(false));

async function figuresOf(tx: Transaction, tenant: string, campaign: string, other: Awaited<ReturnType<typeof around>>): Promise<ReportFigures> {
  const work = await workSummaryOf(tx, tenant, campaign), budget = await budgetSummaryOf(tx, tenant, campaign);
  return {
    tasks: { done: work.tasks.done, total: work.tasks.total }, milestones: { reached: work.milestones.reached, total: work.milestones.total },
    ...other, budget: budget ? { currency: budget.currency, plannedCents: budget.plannedCents, spentCents: budget.spentCents } : null,
  };
}


/**
 * A finished report's figures are counted from all of the ministry's records, not only those its finisher may open: read as the ministry's owner, on the
 * server, after the finisher's own right to finish is checked. Only totals leave this function. Anything that can't be read stops the finish.
 */
async function fullFigures(db: Database, userId: string, tenant: string, campaign: string) {
  const owner = await withTenant(db, userId, tenant, "campaigns:activate", async (tx, tenantId) => {
    await campaignRow(tx, tenantId, campaign);
    const [row] = await tx.select({ userId: workspaceMembers.userId }).from(workspaceMembers).where(and(eq(workspaceMembers.tenantId, tenantId), eq(workspaceMembers.roleId, "owner"))).limit(1);
    return row?.userId;
  });
  try {
    if (!owner) throw new AccessError(409, "");
    const other = await around(db, owner, tenant, campaign, (error) => { if (error instanceof AccessError && error.status === 404) return null; throw error; });
    return await withTenant(db, owner, tenant, "giving:record", async (tx, tenantId) => ({
      figures: await figuresOf(tx, tenantId, campaign, other), raised: await campaignIncomeByCurrency(tx, tenantId, campaign) }));
  } catch (error) {
    if (error instanceof AccessError) throw new AccessError(409, message("ProjectReport.figuresUnavailable"));
    throw error;
  }
}

async function campaignRow(tx: Transaction, tenant: string, campaign: string) {
  const [row] = await tx.select({ archivedAt: campaigns.archivedAt }).from(campaigns).where(and(eq(campaigns.tenantId, tenant), eq(campaigns.id, campaign)));
  if (!row) throw missing();
  return row;
}
/** Finished reports for anyone who reads the project; the one being written only for those who may write it. */
export async function getCampaignReport(db: Database, userId: string, workspace: string, campaignId: string): Promise<CampaignReportView> {
  const tenant = uuidInput.parse(workspace), campaign = uuidInput.parse(campaignId);
  const [other, money, followUp] = await Promise.all([around(db, userId, tenant, campaign), may(db, userId, tenant, "giving:record"), may(db, userId, tenant, "followup:manage")]);
  return withTenant(db, userId, tenant, "campaigns:read", async (tx, tenantId, _role, access) => {
    const archived = (await campaignRow(tx, tenantId, campaign)).archivedAt !== null;
    const write = !archived && can(access, "campaigns:write");
    const rows = await tx.select({ report: campaignReports, finishedByName: users.name }).from(campaignReports).leftJoin(users, eq(users.id, campaignReports.finishedBy))
      .where(and(eq(campaignReports.tenantId, tenantId), eq(campaignReports.campaignId, campaign))).orderBy(desc(campaignReports.version));
    const stored = money ? await tx.select().from(campaignReportMoney).where(eq(campaignReportMoney.tenantId, tenantId)).orderBy(campaignReportMoney.currency) : [];
    const storedFor = (report: string) => money ? stored.filter((row) => row.reportId === report).map((row) => ({ currency: row.currency, raisedCents: row.raisedCents.toString() })) : null;
    const files = await projectFilesOf(tx, tenantId, access, campaign);
    // A finished report keeps the follow-up totals; only those who may see follow-up are shown them.
    const view = (row: typeof rows[number], figures: ReportFigures, raised: ReportView["raised"]): ReportView => ({
      id: row.report.id, version: row.report.version, status: row.report.status, summary: row.report.summary, revision: row.report.revision,
      finishedAt: row.report.finishedAt?.toISOString() ?? null, finishedByName: row.finishedByName?.trim() || null, figures: followUp ? figures : { ...figures, followUp: null }, raised,
      // A file the reader may not see, or that left the project, is left out whole.
      evidence: files.filter((file) => row.report.evidence.includes(file.id)) });
    let open: ReportView | null = null;
    const current = rows.find((row) => row.report.status !== "finished");
    if (current && write) open = view(current, await figuresOf(tx, tenantId, campaign, other), money ? await campaignIncomeByCurrency(tx, tenantId, campaign) : null);
    return { open, write, files: open?.status === "draft" ? files : [], finish: !archived && can(access, "campaigns:activate"),
      finished: rows.filter((row) => row.report.status === "finished").map((row) => view(row, row.report.figures as ReportFigures, storedFor(row.report.id))) };
  });
}

/**
 * Start a draft, save it, send it to review, send it back, or finish it (whoever may run the project). Finishing keeps the figures counted at that moment;
 * that version never changes afterwards. Reopening it starts the next version in review and keeps the finished one.
 */
export async function changeCampaignReport(db: Database, userId: string, workspace: string, campaignId: string, raw: unknown) {
  const tenant = uuidInput.parse(workspace), campaign = uuidInput.parse(campaignId), input = reportAction.parse(raw);
  const counted = input.action === "finish" ? await fullFigures(db, userId, tenant, campaign) : null;
  await withTenant(db, userId, tenant, input.action === "finish" || input.action === "revise" ? "campaigns:activate" : "campaigns:write", async (tx, tenantId, _role, access) => {
    if ((await campaignRow(tx, tenantId, campaign)).archivedAt) throw missing();
    // One writer at a time per project, so two starts make one draft.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`report:${campaign}`}, 0))`);
    const where = and(eq(campaignReports.tenantId, tenantId), eq(campaignReports.campaignId, campaign));
    const [current] = await tx.select().from(campaignReports).where(and(where, sql`${campaignReports.status} <> 'finished'`));
    if (input.action === "start" || input.action === "revise") {
      if (current) return;
      const [last] = await tx.select().from(campaignReports).where(where).orderBy(desc(campaignReports.version)).limit(1);
      if (input.action === "start" ? last : !last) return;
      const [next] = await tx.insert(campaignReports).values({ tenantId, campaignId: campaign, version: (last?.version ?? 0) + 1, summary: last?.summary ?? "", evidence: last?.evidence ?? [], createdBy: userId }).returning({ id: campaignReports.id });
      if (input.action === "revise") {
        await tx.update(campaignReports).set({ status: "review", revision: 2, updatedAt: new Date() }).where(and(where, eq(campaignReports.id, next.id)));
        await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "campaign.report.revise", targetId: next.id, metadata: { campaign } });
      }
    } else {
      const next = { save: current?.status, submit: "review", reopen: "draft", finish: "finished" } as const;
      // The words are changed in the draft; a report in review is finished as read, or sent back.
      if (!current || current.revision !== input.revision || (input.action === "finish" ? current.status !== "review" : input.action === "reopen" ? current.status !== "review" : current.status !== "draft")) throw stale();
      const summary = current.status === "draft" && input.summary !== undefined ? input.summary : current.summary;
      const finishing = input.action === "finish";
      let evidence = current.evidence;
      if (current.status === "draft" && input.evidence) {
        // Only the project's files this person may see can be picked, and a pick they cannot see is left as it was.
        const mine = new Set((await projectFilesOf(tx, tenantId, access, campaign)).map((file) => file.id));
        if (input.evidence.some((id) => !mine.has(id))) throw missing();
        evidence = [...current.evidence.filter((id) => !mine.has(id)), ...new Set(input.evidence)].slice(0, 20);
      }
      if (finishing) {
        if (counted!.raised.length) await tx.insert(campaignReportMoney).values(counted!.raised.map((line) => ({ tenantId, reportId: current.id, currency: line.currency, raisedCents: BigInt(line.raisedCents) })));
        const { figures } = counted!;
        await tx.update(campaignReports).set({ status: "finished", figures, summary, revision: current.revision + 1, finishedBy: userId, finishedAt: new Date(), updatedAt: new Date() })
          .where(and(where, eq(campaignReports.id, current.id)));
      } else {
        await tx.update(campaignReports).set({ status: next[input.action], summary, evidence, revision: current.revision + 1, updatedAt: new Date() }).where(and(where, eq(campaignReports.id, current.id)));
      }
      await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: `campaign.report.${input.action}`, targetId: current.id, metadata: { campaign } });
    }
  });
  return getCampaignReport(db, userId, tenant, campaign);
}
