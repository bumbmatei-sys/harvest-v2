import { addStarters, provisionDepartments } from "./campaign-boards";
import { randomUUID } from "node:crypto";
import { checkCapacity } from "./plans";
import { and, desc, eq, isNull, notInArray, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { auditLogs, campaignDraftAssignments, campaignDrafts, campaigns, workspaceMembers } from "../db/schema";
import { uuidInput } from "../lib/contact-input";
import {
  campaignArchiveInput, campaignArchiveLock, campaignStatusInput, campaignTemplates, createDraftInput, defaultBudget, defaultOutreach, draftClientKey, placeIssues, saveInput, validateDraft, toolsStep,
  versionInput, finishInput, wizardSteps, type DataStep, type DraftSnapshot, type Issue,
} from "../lib/campaign-wizard";
import { budgetCurrencyOf } from "../lib/campaign-budget";
import { startersFor } from "../lib/campaign-starters";
import { meterRoom } from "./plans";
import { message, type MessageKey } from "../i18n/messages";
import { insertCampaign } from "./campaigns";
import { createDraftForm } from "./crm-forms";
import { insertWizardDraftLink } from "./connect-links";
import { invitationsOf, revokeOutside } from "./campaign-wizard-invitations";
import { currencyOrder } from "./giving-people";
import { AccessError, can } from "./permissions";
import { withTenant } from "./tenancy";

const draftColumns = {
  tenantId: campaignDrafts.tenantId, id: campaignDrafts.id, createdBy: campaignDrafts.createdBy, status: campaignDrafts.status, version: campaignDrafts.version,
  currentStep: campaignDrafts.currentStep, type: campaignDrafts.type, name: campaignDrafts.name, description: campaignDrafts.description,
  mission: campaignDrafts.mission, country: campaignDrafts.country, cityRegion: campaignDrafts.cityRegion, startDate: campaignDrafts.startDate,
  endDate: campaignDrafts.endDate, timeZone: campaignDrafts.timeZone, structure: campaignDrafts.structure, departments: campaignDrafts.departments,
  modules: campaignDrafts.modules, budget: campaignDrafts.budget, outreach: campaignDrafts.outreach, campaignId: campaignDrafts.campaignId,
  finishedAt: campaignDrafts.finishedAt, coverFileId: campaignDrafts.coverFileId, createdAt: campaignDrafts.createdAt, updatedAt: campaignDrafts.updatedAt,
};
type DraftRow = Omit<typeof campaignDrafts.$inferSelect, "clientKey">;
export const DRAFT_LIST_LIMIT = 50;

// Audit rows say what happened and to which draft. Never a name, a note or a person.
const audit = (tx: Transaction, tenantId: string, actorId: string, action: string, targetId: string, metadata: Record<string, string> = {}) =>
  tx.insert(auditLogs).values({ tenantId, actorId, action, targetId, metadata });

const snapshot = (row: DraftRow): DraftSnapshot => row;
async function assignmentsOf(tx: Transaction, tenantId: string, draftId: string) {
  return tx.select({ id: campaignDraftAssignments.id, userId: campaignDraftAssignments.userId, department: campaignDraftAssignments.department, role: campaignDraftAssignments.role })
    .from(campaignDraftAssignments).where(and(eq(campaignDraftAssignments.tenantId, tenantId), eq(campaignDraftAssignments.draftId, draftId)))
    .orderBy(campaignDraftAssignments.department, campaignDraftAssignments.role, campaignDraftAssignments.userId);
}
async function view(tx: Transaction, row: DraftRow) {
  const issues: Issue[] = validateDraft(snapshot(row));
  return { ...row, taskRoom: await meterRoom(tx, row.tenantId, "tasks"), assignments: await assignmentsOf(tx, row.tenantId, row.id), invitations: await invitationsOf(tx, row.tenantId, row.id), issues, ready: issues.length === 0 };
}
// No row lock: the update policies hide a closed draft from a locking read, which would turn "already finished" into "not found". Every write below
// is a conditional update on the version and status instead, so concurrent writers still serialise.
async function visibleDraft(tx: Transaction, tenantId: string, id: string) {
  const [row] = await tx.select(draftColumns).from(campaignDrafts).where(and(eq(campaignDrafts.tenantId, tenantId), eq(campaignDrafts.id, id)));
  if (!row) throw new AccessError(404, message("Campaigns.draftNotFound"));
  return row as DraftRow;
}
// An open draft is edited and finished by anyone in the ministry who can write campaigns (founder decision, 25 Nov); the version check keeps two
// people from overwriting each other. A closed draft (finished or discarded) changes no more.
function openDraft(row: DraftRow) {
  if (row.status !== "draft") throw new AccessError(409, message("Campaigns.draftClosed"));
}
const stale = () => new AccessError(409, message("Campaigns.draftChanged"), { reason: "stale" });

/** The currency this ministry's giving is mostly in, where the person making the project may see it and projects can be budgeted in it. */
async function ownCurrency(tx: Transaction, tenantId: string) {
  return budgetCurrencyOf((await currencyOrder(tx, tenantId))[0] ?? null) ?? defaultBudget.currency;
}

export async function createDraft(db: Database, userId: string, workspace: string, data: unknown, key: unknown) {
  const { type } = createDraftInput.parse(data ?? {}), clientKey = draftClientKey.parse(key);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", async (tx, tenantId) => {
    const template = type ? campaignTemplates[type] : null;
    const [inserted] = await tx.insert(campaignDrafts).values({
      tenantId, createdBy: userId, clientKey, type, departments: template ? [...template.departments] : [], modules: template ? [...template.modules] : [],
      budget: { ...defaultBudget, currency: await ownCurrency(tx, tenantId) }, outreach: { ...defaultOutreach }, currentStep: type ? 2 : 1,
    }).onConflictDoNothing({ target: [campaignDrafts.tenantId, campaignDrafts.createdBy, campaignDrafts.clientKey] }).returning(draftColumns);
    if (inserted) await audit(tx, tenantId, userId, "campaign.draft.create", inserted.id);
    // A retried create returns the draft the first call made.
    const row = inserted ?? (await tx.select(draftColumns).from(campaignDrafts)
      .where(and(eq(campaignDrafts.tenantId, tenantId), eq(campaignDrafts.createdBy, userId), eq(campaignDrafts.clientKey, clientKey))))[0];
    return { created: Boolean(inserted), draft: await view(tx, row as DraftRow) };
  });
}

export async function listDrafts(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", async (tx, tenantId) => {
    const rows = await tx.select({ id: campaignDrafts.id, createdBy: campaignDrafts.createdBy, name: campaignDrafts.name, type: campaignDrafts.type,
      currentStep: campaignDrafts.currentStep, version: campaignDrafts.version, updatedAt: campaignDrafts.updatedAt }).from(campaignDrafts)
      .where(and(eq(campaignDrafts.tenantId, tenantId), eq(campaignDrafts.status, "draft")))
      .orderBy(desc(campaignDrafts.updatedAt), desc(campaignDrafts.id)).limit(DRAFT_LIST_LIMIT);
    return { drafts: rows };
  });
}

export async function getDraft(db: Database, userId: string, workspace: string, draft: string) {
  const id = uuidInput.parse(draft);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", async (tx, tenantId) => view(tx, await visibleDraft(tx, tenantId, id)));
}

/** Autosave one step. The version the client last saw must still be current: otherwise 409 and nothing is written. */
export async function saveDraftStep(db: Database, userId: string, workspace: string, draft: string, raw: unknown) {
  const id = uuidInput.parse(draft), { version, step, data } = saveInput.parse(raw);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", async (tx, tenantId) => {
    const current = await visibleDraft(tx, tenantId, id);
    openDraft(current);
    if (current.version !== version) throw stale();
    const changes = await stepChanges(tx, tenantId, current, step, data);
    const reached = Math.max(current.currentStep, Math.min(wizardSteps.length, wizardSteps.indexOf(step) + 2));
    const [row] = await tx.update(campaignDrafts).set({ ...changes.columns, currentStep: reached, version: version + 1, updatedAt: new Date() })
      .where(and(eq(campaignDrafts.tenantId, tenantId), eq(campaignDrafts.id, id), eq(campaignDrafts.version, version), eq(campaignDrafts.status, "draft")))
      .returning(draftColumns);
    // A concurrent save won the race: the conditional update touched nothing, so no assignment below runs.
    if (!row) throw stale();
    if (changes.dropDepartmentsOutside) {
      // People and pending invitations in a department that is no longer on the draft go with it.
      if (changes.dropDepartmentsOutside.length) await tx.delete(campaignDraftAssignments).where(and(eq(campaignDraftAssignments.tenantId, tenantId),
        eq(campaignDraftAssignments.draftId, id), notInArray(campaignDraftAssignments.department, changes.dropDepartmentsOutside)));
      else await tx.delete(campaignDraftAssignments).where(and(eq(campaignDraftAssignments.tenantId, tenantId), eq(campaignDraftAssignments.draftId, id)));
      await revokeOutside(tx, tenantId, id, changes.dropDepartmentsOutside);
    }
    await audit(tx, tenantId, userId, "campaign.draft.save", id, { step, version: String(row.version) });
    return view(tx, row as DraftRow);
  });
}

type StepChange = { columns: Partial<typeof campaignDrafts.$inferInsert>; dropDepartmentsOutside?: string[] };
async function stepChanges(tx: Transaction, tenantId: string, current: DraftRow, step: DataStep, data: Record<string, unknown>): Promise<StepChange> {
  switch (step) {
    case "type": {
      const type = data.type as NonNullable<DraftRow["type"]>;
      if (type === current.type) return { columns: {} };
      // A different type loads that type's template again. People already placed in a department the template drops are removed with it.
      const template = campaignTemplates[type];
      return { columns: { type, departments: [...template.departments], modules: [...template.modules] }, dropDepartmentsOutside: [...template.departments] };
    }
    case "basics": return { columns: { name: data.name as string, description: data.description as string | null, mission: data.mission as string | null } };
    case "place": return { columns: data as StepChange["columns"] };
    case "tools": return { columns: { modules: data.modules as string[] } };
    case "budget": return { columns: { budget: data as DraftRow["budget"] } };
    case "connect": return { columns: { outreach: data as DraftRow["outreach"] } };
    case "leaders": return { columns: { departments: data.departments as string[] }, dropDepartmentsOutside: data.departments as string[] };
  }
}
export async function discardDraft(db: Database, userId: string, workspace: string, draft: string, raw: unknown) {
  const id = uuidInput.parse(draft), { version } = versionInput.parse(raw);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", async (tx, tenantId, role) => {
    const current = await visibleDraft(tx, tenantId, id);
    if (current.status === "discarded") return view(tx, current);
    if (current.status === "finished") throw new AccessError(409, message("Campaigns.draftClosed"));
    // The creator (while still allowed to edit) or an owner/admin may discard; the policies enforce the same.
    if (current.createdBy !== userId && role !== "owner" && role !== "admin") throw new AccessError(403, message("Campaigns.draftNotYours"));
    if (current.version !== version) throw stale();
    const [row] = await tx.update(campaignDrafts).set({ status: "discarded", version: version + 1, updatedAt: new Date() })
      .where(and(eq(campaignDrafts.tenantId, tenantId), eq(campaignDrafts.id, id), eq(campaignDrafts.version, version), eq(campaignDrafts.status, "draft")))
      .returning(draftColumns);
    if (!row) throw stale();
    await audit(tx, tenantId, userId, "campaign.draft.discard", id);
    return view(tx, row as DraftRow);
  });
}

/**
 * Finish: one transaction creates the campaign (status draft, so nothing is public) and closes the draft. Idempotent: finishing a draft that is
 * already finished returns the same campaign without a second one. The campaign row never gets the draft's budget or outreach settings;
 * those stay on the finished draft until the setup that reads them exists.
 */
export async function finishDraft(db: Database, userId: string, workspace: string, draft: string, raw: unknown) {
  const id = uuidInput.parse(draft), { version, starters } = finishInput.parse(raw);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", async (tx, tenantId, role) => {
    const current = await visibleDraft(tx, tenantId, id);
    if (current.status === "finished") return { draft: await view(tx, current), campaignId: current.campaignId as string };
    openDraft(current);
    if (current.version !== version) throw stale();
    const issues = validateDraft(snapshot(current));
    if (issues.length) throw new AccessError(400, message("Campaigns.draftIncomplete"), { issues: issues.map((issue) => `${issue.step}:${issue.code}`).join(",") });
    // The creator stays the campaign's owner when someone else finishes the draft, as long as the creator can still write campaigns here.
    const [creator] = current.createdBy === userId ? [{ roleId: role }] : await tx.select({ roleId: workspaceMembers.roleId }).from(workspaceMembers)
      .where(and(eq(workspaceMembers.tenantId, tenantId), eq(workspaceMembers.userId, current.createdBy)));
    const owner = creator && creator.roleId !== "viewer" ? current.createdBy : userId;
    const campaign = await insertCampaign(tx, userId, tenantId, {
      name: current.name, type: current.type, description: current.description, mission: current.mission, country: current.country,
      cityRegion: current.cityRegion, startDate: current.startDate, endDate: current.endDate, timeZone: current.timeZone, structure: current.structure,
    }, `wizard-${id}`, { owner, coverFileId: current.coverFileId, tools: current.modules });
    // Public Campaign Registration gets one unpublished registration form, but only when the person finishing may create forms (owners and admins); the id
    // is chosen here and recorded by the same update that wins the finish, so a losing or repeated finish creates none.
    const registrationFormId = current.outreach.registration && can(role, "crm:forms_manage") ? randomUUID() : null;
    const [row] = await tx.update(campaignDrafts).set({ status: "finished", campaignId: campaign.id, finishedAt: new Date(), version: version + 1, updatedAt: new Date(), ...(registrationFormId ? { registrationFormId } : {}) })
      .where(and(eq(campaignDrafts.tenantId, tenantId), eq(campaignDrafts.id, id), eq(campaignDrafts.version, version), eq(campaignDrafts.status, "draft")))
      .returning(draftColumns);
    if (!row) {
      // A concurrent finish of this same draft won: the campaign above is that one (same key), so report it rather than an error.
      const settled = await visibleDraft(tx, tenantId, id);
      if (settled.status === "finished" && settled.campaignId === campaign.id) return { draft: await view(tx, settled), campaignId: campaign.id };
      throw stale();
    }
    await provisionDepartments(tx, tenantId, campaign.id, userId, row.departments);
    await addStarters(tx, tenantId, campaign.id, userId, startersFor(row.type, row.departments).filter((item) => starters.includes(item.key))
      .map((item) => ({ ...item, title: message(`CampaignStarters.${item.key}` as MessageKey) })), row.startDate);
    // Only the finish that won the update gets here, so a retry or a second tab never adds a second link.
    if (current.outreach.qrResponse) await insertWizardDraftLink(tx, userId, tenantId, campaign.id);
    if (registrationFormId) await createDraftForm(tx, tenantId, userId, { id: registrationFormId, title: message("Campaigns.registrationFormTitle", { name: campaign.name }).slice(0, 200) });
    await audit(tx, tenantId, userId, "campaign.draft.finish", id, { campaign: campaign.id });
    return { draft: await view(tx, row as DraftRow), campaignId: campaign.id };
  });
}

/** Which tools the project page shows. Owners and admins, on a live campaign; changes only the list. */
export async function setCampaignTools(db: Database, userId: string, workspace: string, campaign: string, raw: unknown) {
  const id = uuidInput.parse(campaign), { modules } = toolsStep.parse(raw);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:activate", async (tx, tenantId) => {
    const [row] = await tx.update(campaigns).set({ tools: modules, updatedAt: new Date() })
      .where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, id), isNull(campaigns.archivedAt))).returning({ id: campaigns.id, tools: campaigns.tools });
    if (!row) throw new AccessError(404, message("Campaigns.notFound"));
    await audit(tx, tenantId, userId, "campaign.tools", id);
    return row;
  });
}

/**
 * Activate or return a campaign to draft. State only: this never publishes a page, form, QR link or donation page and sends nothing. It needs
 * the place, dates and time zone, so a half-set-up campaign cannot be marked active.
 */
export async function setCampaignStatus(db: Database, userId: string, workspace: string, campaign: string, raw: unknown) {
  const id = uuidInput.parse(campaign), { status } = campaignStatusInput.parse(raw);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:activate", async (tx, tenantId) => {
    const [current] = await tx.select({ id: campaigns.id, status: campaigns.status, country: campaigns.country, cityRegion: campaigns.cityRegion,
      startDate: campaigns.startDate, endDate: campaigns.endDate, timeZone: campaigns.timeZone, structure: campaigns.structure }).from(campaigns)
      .where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, id), isNull(campaigns.archivedAt))).for("update");
    if (!current) throw new AccessError(404, message("Campaigns.notFound"));
    if (current.status === status) return { id, status };
    if (status === "active") {
      // A project edited after quick create has its place as one line, without a country.
      const issues = placeIssues({ ...current, country: current.country ?? current.cityRegion });
      if (issues.length) throw new AccessError(409, message("Campaigns.notReady"), { issues: issues.map((issue) => issue.code).join(",") });
    }
    // Activation is the capacity event for projects; drafts and archives do not count.
    if (status === "active" && current.status !== "active") await checkCapacity(tx, tenantId, "activeProjects", 1);
    const [row] = await tx.update(campaigns).set({ status, updatedAt: new Date() })
      .where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, id), isNull(campaigns.archivedAt))).returning({ id: campaigns.id, status: campaigns.status });
    if (!row) throw new AccessError(404, message("Campaigns.notFound"));
    await audit(tx, tenantId, userId, status === "active" ? "campaign.activate" : "campaign.deactivate", id);
    return row;
  });
}

/**
 * Archive or restore a project. Archiving hides it from the project lists and pickers and closes its QR links until it is restored; gifts, budget,
 * tasks and people stay as they are. Owners and admins, like a status change. Restoring an active project counts against the plan again.
 */
export async function setCampaignArchived(db: Database, userId: string, workspace: string, campaign: string, raw: unknown) {
  const id = uuidInput.parse(campaign), { archived } = campaignArchiveInput.parse(raw);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:activate", async (tx, tenantId) => {
    const own = and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, id));
    // Waits for task writes already in flight on this project, and holds new ones until the archive is committed.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${campaignArchiveLock(id)}, 0))`);
    const [current] = await tx.select({ status: campaigns.status, archivedAt: campaigns.archivedAt }).from(campaigns).where(own).for("update");
    if (!current) throw new AccessError(404, message("Campaigns.notFound"));
    if ((current.archivedAt !== null) === archived) return { id, archived };
    if (!archived && current.status === "active") await checkCapacity(tx, tenantId, "activeProjects", 1);
    const now = new Date();
    const [row] = await tx.update(campaigns).set({ archivedAt: archived ? now : null, updatedAt: now }).where(own).returning({ id: campaigns.id });
    if (!row) throw new AccessError(404, message("Campaigns.notFound"));
    await audit(tx, tenantId, userId, archived ? "campaign.archive" : "campaign.restore", id);
    return { id, archived };
  });
}
