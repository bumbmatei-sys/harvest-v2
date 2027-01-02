import "server-only";
import { and, desc, eq, inArray, isNull, gte, lt, isNotNull, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, automationRuns, automationSteps, campaignLinks, campaigns, contacts, crmTasks, docs, followUpCases, fundraisingCampaigns, givingContactLinks, givingLedgerEntries, workspaceMembers } from "../db/schema";
import type { FeedItem } from "../lib/notification-feed";
import { automaticSteps, type AutomaticState, type AutomaticStep } from "../lib/automatic-steps";
import { taskInput } from "../lib/crm-tasks";
import type { DocContent } from "../lib/docs";
import { zonedIsoDate } from "../lib/time-zone";
import { createTaskInTenant } from "./crm-tasks";
import { createDocInTenant } from "./docs";
import { docsEnabled } from "./docs-access";
import { ministryTimeZone } from "./ministry-time-zone";
import { message } from "../i18n/messages";
import { AccessError, can } from "./permissions";
import { withTenant } from "./tenancy";

/** U07: automatic steps. Owners and admins only, checked again in the transaction that makes each record; one record per source. */
const stepInput = z.object({ step: z.enum(automaticSteps), enabled: z.boolean() }).strict();
const PER_RUN = 20;
/** The words a step writes into what it makes, in the language of whoever's screen ran it. */
export type AutomaticWords = { followUpTask: string; thanksTask: string; thanksTaskBody: string; reportTitle: (project: string) => string; reportHeadings: string[] };
/** Each part of the report under its own heading, with a line to write on. */
const outline = (headings: string[]): DocContent => ({ type: "doc", content: headings.flatMap((text) => [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] }, { type: "paragraph" }]) });
/** The ministry has no room for more of what a step makes: trying the rest would only fail the same way. */
const full = (error: unknown) => error instanceof AccessError && (error.details?.reason === "plan_limit" || error.message === message("Errors.docsLimitReached"));

/** The stored role, not the effective one: a helper with the Settings right reads as "admin" elsewhere, and is not one here. */
const owners = <T>(db: Database, user: string, tenant: string, run: (tx: Transaction, tenantId: string, access: string) => Promise<T>) =>
  withTenant(db, user, tenant, "settings:write", (tx, tenantId, _role, access) => {
    if (access !== "owner" && access !== "admin") throw new AccessError(403, message("Errors.youDoNotHavePermissionToDoThat"));
    return run(tx, tenantId, access);
  });

export function getAutomaticSteps(db: Database, user: string, tenant: string): Promise<AutomaticState> {
  return owners(db, user, tenant, async (tx, tenantId, access) => {
    const on = await tx.select().from(automationSteps).where(eq(automationSteps.tenantId, tenantId));
    const runs = await tx.select().from(automationRuns).where(eq(automationRuns.tenantId, tenantId)).orderBy(desc(automationRuns.ranAt), desc(automationRuns.id)).limit(50);
    const made = runs.flatMap((run) => (run.recordId ? [run.recordId] : []));
    const present = new Set<string>(), about = new Map<string, string>();
    if (made.length) {
      const tasks = await tx.select({ id: crmTasks.id, contactId: crmTasks.contactId }).from(crmTasks).where(and(eq(crmTasks.tenantId, tenantId), inArray(crmTasks.id, made), isNull(crmTasks.archivedAt)));
      for (const row of tasks) present.add(row.id);
      for (const row of await tx.select({ id: docs.id }).from(docs).where(and(eq(docs.tenantId, tenantId), inArray(docs.id, made), isNull(docs.deletedAt)))) present.add(row.id);
      const people = tasks.flatMap((row) => (row.contactId ? [row.contactId] : []));
      if (people.length && can(access, "contacts:read")) {
        const names = new Map((await tx.select({ id: contacts.id, name: contacts.name }).from(contacts).where(and(eq(contacts.tenantId, tenantId), inArray(contacts.id, people), isNull(contacts.erasedAt)))).map((row) => [row.id, row.name]));
        for (const row of tasks) { const name = row.contactId ? names.get(row.contactId) : undefined; if (name) about.set(row.id, name); }
      }
    }
    const projects = runs.filter((run) => run.step === "project_report").map((run) => run.sourceId);
    if (projects.length && can(access, "campaigns:read")) {
      const names = new Map((await tx.select({ id: campaigns.id, name: campaigns.name }).from(campaigns).where(and(eq(campaigns.tenantId, tenantId), inArray(campaigns.id, projects)))).map((row) => [row.id, row.name]));
      for (const run of runs) { const name = names.get(run.sourceId); if (name && run.recordId) about.set(run.recordId, name); }
    }
    // A thank-you task names nobody: who gave is read from the gift itself, here, where only owners and admins look.
    const thanked = runs.filter((run) => run.step === "thanks_task" && run.recordId);
    if (thanked.length && can(access, "contacts:read")) {
      const givers = new Map((await tx.select({ entryId: givingContactLinks.entryId, name: contacts.name }).from(givingContactLinks)
        .innerJoin(contacts, and(eq(contacts.tenantId, givingContactLinks.tenantId), eq(contacts.id, givingContactLinks.contactId), isNull(contacts.erasedAt)))
        .where(and(eq(givingContactLinks.tenantId, tenantId), inArray(givingContactLinks.entryId, thanked.map((run) => run.sourceId))))).map((row) => [row.entryId, row.name]));
      for (const run of thanked) { const name = givers.get(run.sourceId); if (name) about.set(run.recordId!, name); }
    }
    return {
      timeZone: await ministryTimeZone(tx, tenantId),
      steps: automaticSteps.map((step) => ({ step, enabled: on.some((row) => row.step === step && row.enabled) })),
      runs: runs.map((run) => {
        const step = run.step as AutomaticStep;
        const href = step !== "project_report" ? `/workspaces/${tenantId}/crm/tasks?assignee=any` : `/workspaces/${tenantId}/docs/${run.recordId}`;
        const there = !!run.recordId && present.has(run.recordId);
        return { id: run.id, step, ranAt: run.ranAt.toISOString(), about: run.recordId ? about.get(run.recordId) ?? null : null, record: there ? { href } : null };
      }),
    };
  });
}

/** Turning a step on starts from now: what already happened is left alone. */
export async function setAutomaticStep(db: Database, user: string, tenant: string, raw: unknown) {
  const input = stepInput.parse(raw);
  await owners(db, user, tenant, async (tx, tenantId) => {
    const enabledAt = input.enabled ? new Date() : null;
    await tx.insert(automationSteps).values({ tenantId, step: input.step, enabled: input.enabled, enabledAt })
      .onConflictDoUpdate({ target: [automationSteps.tenantId, automationSteps.step],
        set: { enabled: input.enabled, ...(input.enabled ? {} : { failedAt: null, failureReadAt: null }), enabledAt: input.enabled ? sql`case when ${automationSteps.enabled} then ${automationSteps.enabledAt} else ${enabledAt!.toISOString()}::timestamptz end` : null } });
    await tx.insert(auditLogs).values({ tenantId, actorId: user, action: input.enabled ? "automation.step.on" : "automation.step.off", targetId: tenantId, metadata: { step: input.step } });
  });
  return getAutomaticSteps(db, user, tenant);
}

export async function stopAutomaticSteps(db: Database, user: string, tenant: string) {
  await owners(db, user, tenant, async (tx, tenantId) => {
    await tx.update(automationSteps).set({ enabled: false, enabledAt: null, failedAt: null, failureReadAt: null }).where(eq(automationSteps.tenantId, tenantId));
    await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "automation.stop_all", targetId: tenantId, metadata: {} });
  });
  return getAutomaticSteps(db, user, tenant);
}

/** The step's row, held until the record is made, so "Stop all" waits for it or stops it. */
async function switchedOn(tx: Transaction, tenantId: string, step: AutomaticStep) {
  const [row] = await tx.select().from(automationSteps).where(and(eq(automationSteps.tenantId, tenantId), eq(automationSteps.step, step))).for("share");
  return row?.enabled ? row.enabledAt : null;
}
const ran = (tenantId: string, step: AutomaticStep) => sql`(select ${automationRuns.sourceId} from ${automationRuns} where ${automationRuns.tenantId} = ${tenantId} and ${automationRuns.step} = ${step})`;

/** Claims the source and makes its record in one transaction: a failure leaves no claim, a second run finds it taken. */
async function once(tx: Transaction, tenantId: string, step: AutomaticStep, sourceId: string, make: () => Promise<string>) {
  const [claim] = await tx.insert(automationRuns).values({ tenantId, step, sourceId }).onConflictDoNothing().returning({ id: automationRuns.id });
  if (!claim) return false;
  const recordId = await make();
  await tx.update(automationRuns).set({ recordId }).where(and(eq(automationRuns.tenantId, tenantId), eq(automationRuns.id, claim.id)));
  return true;
}

/**
 * A confirmed gift to thank for: a first entry written down here (not a correction, a refunded one or a line of an imported bank statement), given by a
 * named person, on or after the day the step was switched on (an older gift written down later is history, not something new to thank for).
 */
async function giftsToThank(tx: Transaction, tenantId: string, since: Date, only?: string) {
  const zone = await ministryTimeZone(tx, tenantId);
  return tx.select({ id: givingLedgerEntries.id, campaignId: sql<string | null>`coalesce(${givingLedgerEntries.campaignId}, ${fundraisingCampaigns.campaignId})` })
    .from(givingLedgerEntries)
    .innerJoin(givingContactLinks, and(eq(givingContactLinks.tenantId, givingLedgerEntries.tenantId), eq(givingContactLinks.entryId, givingLedgerEntries.id)))
    .innerJoin(contacts, and(eq(contacts.tenantId, givingContactLinks.tenantId), eq(contacts.id, givingContactLinks.contactId), isNull(contacts.erasedAt)))
    .leftJoin(fundraisingCampaigns, and(eq(fundraisingCampaigns.tenantId, givingLedgerEntries.tenantId), eq(fundraisingCampaigns.id, givingLedgerEntries.fundraisingId)))
    .where(and(eq(givingLedgerEntries.tenantId, tenantId), eq(givingLedgerEntries.kind, "gift"), isNull(givingLedgerEntries.correctionOf), isNull(givingLedgerEntries.statementFingerprint),
      gte(givingLedgerEntries.confirmedAt, since), gte(givingLedgerEntries.giftDate, zonedIsoDate(since, zone)),
      sql`not exists (select 1 from ${givingLedgerEntries} as undone where undone.tenant_id = ${givingLedgerEntries.tenantId} and undone.correction_of = ${givingLedgerEntries.id})`,
      only ? eq(givingLedgerEntries.id, only) : sql`${givingLedgerEntries.id} not in ${ran(tenantId, "thanks_task")}`))
    .orderBy(givingLedgerEntries.confirmedAt, givingLedgerEntries.id).limit(PER_RUN);
}

/** The person in charge of thanking: the project's owner when the gift was for a project and they may see gifts, else the ministry's owner. */
async function personInCharge(tx: Transaction, tenantId: string, campaignId: string | null) {
  const seesGifts = await tx.select({ userId: workspaceMembers.userId, roleId: workspaceMembers.roleId }).from(workspaceMembers)
    .where(and(eq(workspaceMembers.tenantId, tenantId), inArray(workspaceMembers.roleId, ["owner", "admin"])));
  const [project] = campaignId ? await tx.select({ owner: campaigns.ownerUserId }).from(campaigns).where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, campaignId))) : [];
  return seesGifts.find((member) => member.userId === project?.owner)?.userId ?? seesGifts.find((member) => member.roleId === "owner")?.userId;
}

async function waiting(tx: Transaction, tenantId: string, step: AutomaticStep): Promise<string[]> {
  const since = await switchedOn(tx, tenantId, step);
  if (!since) return [];
  if (step === "followup_task") {
    return (await tx.select({ id: followUpCases.id }).from(followUpCases)
      .where(and(eq(followUpCases.tenantId, tenantId), gte(followUpCases.createdAt, since), notInArray(followUpCases.state, ["closed", "withdrawn"]), sql`${followUpCases.id} not in ${ran(tenantId, step)}`))
      .orderBy(followUpCases.createdAt).limit(PER_RUN)).map((row) => row.id);
  }
  if (step === "thanks_task") return (await giftsToThank(tx, tenantId, since)).map((row) => row.id);
  // Finished: the last day has passed on the ministry's calendar, on or after the day the step was switched on.
  const zone = await ministryTimeZone(tx, tenantId);
  return (await tx.select({ id: campaigns.id }).from(campaigns)
    .where(and(eq(campaigns.tenantId, tenantId), isNull(campaigns.archivedAt), lt(campaigns.endDate, zonedIsoDate(new Date(), zone)), gte(campaigns.endDate, zonedIsoDate(since, zone)), sql`${campaigns.id} not in ${ran(tenantId, step)}`))
    .orderBy(campaigns.endDate, campaigns.id).limit(PER_RUN)).map((row) => row.id);
}

/** True when this call made a record. */
async function runOne(db: Database, user: string, tenant: string, step: AutomaticStep, sourceId: string, words: AutomaticWords) {
  return owners(db, user, tenant, async (tx, tenantId, access) => {
    const since = await switchedOn(tx, tenantId, step);
    if (!since) return false;
    if (step === "followup_task") {
      // The application role may read only these columns of a case.
      const [found] = await tx.select({ contactId: followUpCases.contactId, assigneeId: followUpCases.assigneeId }).from(followUpCases).where(and(eq(followUpCases.tenantId, tenantId), eq(followUpCases.id, sourceId), notInArray(followUpCases.state, ["closed", "withdrawn"])));
      if (!found) return false;
      return once(tx, tenantId, step, sourceId, async () => (await createTaskInTenant(tx, user, tenantId,
        taskInput.parse({ title: words.followUpTask, contactId: found.contactId, assigneeUserId: found.assigneeId ?? undefined }), access, { automatic: true })).id);
    }
    if (step === "thanks_task") {
      const [gift] = await giftsToThank(tx, tenantId, since, sourceId);
      if (!gift) return false;
      const assigneeUserId = await personInCharge(tx, tenantId, gift.campaignId);
      // Nothing about the gift or the giver on the task: everyone who sees tasks would read it, and not all of them may read gifts.
      return once(tx, tenantId, step, sourceId, async () => (await createTaskInTenant(tx, user, tenantId,
        taskInput.parse({ title: words.thanksTask, body: words.thanksTaskBody, assigneeUserId }), access, { automatic: true })).id);
    }
    const [project] = await tx.select({ name: campaigns.name }).from(campaigns).where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, sourceId), isNull(campaigns.archivedAt)));
    if (!project) return false;
    return once(tx, tenantId, step, sourceId, async () => {
      const doc = await createDocInTenant(tx, user, tenantId, { title: words.reportTitle(project.name).slice(0, 200), content: outline(words.reportHeadings) });
      await tx.insert(campaignLinks).values({ tenantId, campaignId: sourceId, docId: doc.id, createdBy: user });
      return doc.id;
    });
  });
}

/**
 * Makes what the switched-on steps owe. Run when an owner or admin opens Tasks, Docs or the steps screen (there is no background worker). Anyone else
 * changes nothing. One that cannot be made (a full ministry) is left for the next time and does not stop the others.
 */
export async function runAutomaticSteps(db: Database, user: string, tenant: string, words: AutomaticWords) {
  const due = await owners(db, user, tenant, async (tx, tenantId) => {
    const list: { step: AutomaticStep; sourceId: string }[] = [];
    for (const step of automaticSteps) if (step !== "project_report" || docsEnabled()) for (const sourceId of await waiting(tx, tenantId, step)) list.push({ step, sourceId });
    return list;
  }).catch((error: unknown) => { if (error instanceof AccessError) return []; throw error; });
  const stopped = new Set<AutomaticStep>(), failed = new Set<AutomaticStep>(), worked = new Set<AutomaticStep>();
  for (const { step, sourceId } of due) if (!stopped.has(step)) await runOne(db, user, tenant, step, sourceId, words).then((made) => { if (made) worked.add(step); }, (error: unknown) => {
    failed.add(step);
    if (full(error)) stopped.add(step);
    console.error("automatic_step_failed", { step, message: error instanceof Error ? error.name : "unknown" });
  });
  for (const step of new Set([...failed, ...worked])) await noteOutcome(db, user, tenant, step, failed.has(step))
    .catch((error: unknown) => console.error("automatic_step_note_failed", { step, message: error instanceof Error ? error.name : "unknown" }));
}

/** The first failure marks the step (and so shows the owner one notice); it stays as it is until the step works again. */
function noteOutcome(db: Database, user: string, tenant: string, step: AutomaticStep, failed: boolean) {
  return owners(db, user, tenant, async (tx, tenantId) => {
    await tx.update(automationSteps).set({ failedAt: failed ? new Date() : null, failureReadAt: null })
      .where(and(eq(automationSteps.tenantId, tenantId), eq(automationSteps.step, step), failed ? isNull(automationSteps.failedAt) : isNotNull(automationSteps.failedAt)));
  });
}

/** The owner's notice for each step that is failing. Nobody else gets one. */
export function automaticStepNotices(db: Database, user: string, workspace: string, root: string): Promise<FeedItem[]> {
  return owners(db, user, workspace, async (tx, tenantId, access) => {
    if (access !== "owner") return [];
    const rows = await tx.select().from(automationSteps).where(and(eq(automationSteps.tenantId, tenantId), isNotNull(automationSteps.failedAt)));
    return rows.map((row) => ({ source: "automation" as const, id: row.step, kind: `step_failed_${row.step}`, subject: null, actorName: null,
      createdAt: row.failedAt!.toISOString(), unread: !row.failureReadAt, href: `${root}/home?settings=ministry/automatic` }));
  });
}

export function readAutomaticStepNotices(db: Database, user: string, workspace: string, steps: string[]) {
  return owners(db, user, workspace, async (tx, tenantId, access) => {
    if (access !== "owner") return;
    await tx.update(automationSteps).set({ failureReadAt: new Date() }).where(and(eq(automationSteps.tenantId, tenantId), inArray(automationSteps.step, steps), isNotNull(automationSteps.failedAt)));
  });
}
