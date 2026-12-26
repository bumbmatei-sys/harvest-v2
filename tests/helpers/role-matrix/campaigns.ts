import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import {
  campaignLinks, campaignReports,
  taskProjects, campaignBudgetLines, campaignChecklistItems, campaignDraftAssignments, campaignDraftInvitations,
  campaignDrafts, ministryExpenses, campaignFollowupTeam, campaigns, crmTasks, volunteers, volunteerRoles,
} from "@/db/schema";
import { createCampaignMilestone, createCampaignTask } from "@/server/campaign-boards";
import { createBudgetLine, createExpense } from "@/server/campaign-budget";
import { createCampaign } from "@/server/campaigns";
import { createContact } from "@/server/contacts";
import { createDraft, finishDraft, saveDraftStep } from "@/server/campaign-wizard";
import { inviteToDraft } from "@/server/campaign-wizard-invitations";
import { areaCases, managers, readers, writers, type MatrixFixture } from "./cases";

const localTitle = "Synthetic campaign matrix";
const foreignTitle = "Synthetic other ministry campaign matrix";
const place = {
  country: "US", cityRegion: "Example City", startDate: "2026-03-01", endDate: "2026-03-03",
  timeZone: "UTC", structure: "single",
};
const version = { version: 1 };
const task = { board: "general", title: localTitle };
const milestone = { title: localTitle };
const expense = { spentOn: "2026-03-01", amountCents: "7301", category: "venue", description: localTitle };
const read = { staff: readers, grants: ["campaigns", "view", "manage"], denied: 403 } as const;
const write = { staff: writers, grants: ["campaigns", "manage"], denied: 403 } as const;
const manage = { ...write, staff: managers };
const followup = { staff: managers, grants: ["connect", "manage"], denied: 403 } as const;
const draftTables = [campaignDrafts, campaignDraftAssignments, campaignDraftInvitations] as const;
const boardTables = [taskProjects, crmTasks] as const;

async function newCampaign({ db, people }: MatrixFixture, title = localTitle, foreign = false) {
  const { id } = await createCampaign(db, foreign ? people.outsider : people.owner, foreign ? people.other : people.tenant,
    { type: "conference", name: title, ...place }, randomUUID());
  return id;
}

async function newDraft({ db, people }: MatrixFixture) {
  const { draft } = await createDraft(db, people.owner, people.tenant, { type: "conference" }, randomUUID());
  return draft;
}

export async function seedCampaigns(fixture: MatrixFixture) {
  const { db, people } = fixture;
  const own = await newCampaign(fixture);
  const foreign = await newCampaign(fixture, foreignTitle, true);
  await createCampaignTask(db, people.owner, people.tenant, own, task);
  await createCampaignTask(db, people.outsider, people.other, foreign, { ...task, title: foreignTitle });
  await createExpense(db, people.owner, people.tenant, own, expense);
  await createExpense(db, people.outsider, people.other, foreign, { ...expense, amountCents: "8829", description: foreignTitle });
  const { draft: foreignDraft } = await createDraft(db, people.outsider, people.other, { type: "conference" }, randomUUID());
  return { own, foreign, ownDraft: (await newDraft(fixture)).id, foreignDraft: foreignDraft.id };
}

type Records = Awaited<ReturnType<typeof seedCampaigns>>;
const campaignPath = "/[campaignId]";
const campaign = (records: Records) => ({
  params: { campaignId: records.own }, excluded: [records.foreign, foreignTitle],
});
const foreignCampaign = (records: Records) => ({ foreign: { campaignId: records.foreign }, missing: { campaignId: randomUUID() } });
const ownCampaign = (_: MatrixFixture, records: Records) => campaign(records);
const draft = (_: MatrixFixture, records: Records) => ({
  params: { draftId: records.ownDraft }, excluded: [records.foreignDraft, foreignTitle],
});
const campaignIsVisible = (text: string, records: Records) => expect(JSON.parse(text).campaignId).toBe(records.own);

function updateWork(kind: "task" | "milestone", body: object) {
  return async (fixture: MatrixFixture, records: Records) => {
    const { db, people } = fixture;
    const param: Record<string, string> = kind === "task"
      ? { taskId: (await createCampaignTask(db, people.owner, people.tenant, records.own, task)).id }
      : { milestoneId: (await createCampaignMilestone(db, people.owner, people.tenant, records.own, milestone)).id };
    return { ...campaign(records), params: { ...campaign(records).params, ...param }, body };
  };
}

function updateBudget(kind: "line" | "expense", body: object) {
  return async (fixture: MatrixFixture, records: Records) => {
    const { db, people } = fixture;
    const campaignId = await newCampaign(fixture);
    const param: Record<string, string> = kind === "line"
      ? { lineId: (await createBudgetLine(db, people.owner, people.tenant, campaignId, { category: "venue", plannedCents: "5000" })).id }
      : { expenseId: (await createExpense(db, people.owner, people.tenant, campaignId, expense)).id };
    return { ...campaign(records), params: { campaignId, ...param }, body };
  };
}

export const campaignCases = areaCases<Records>("/campaigns", [
  { path: "/picker", method: "GET", ...read, verify: (text) => { expect(text).toContain("rows"); expect(text).not.toContain(foreignTitle); } },
  { path: campaignPath + "/summary", method: "GET", ...read, prepare: ownCampaign, foreign: foreignCampaign, verify: campaignIsVisible },
  { path: campaignPath + "/overview", method: "GET", ...write, prepare: ownCampaign, foreign: foreignCampaign, verify: campaignIsVisible },
  {
    path: campaignPath + "/boards", method: "GET", ...read, prepare: ownCampaign, foreign: foreignCampaign,
    verify: (text) => expect(text).toContain(localTitle),
  },
  {
    path: campaignPath + "/boards/tasks", method: "POST", ...write, status: 201, tables: boardTables,
    prepare: (_, records) => ({ ...campaign(records), body: task }),
  },
  {
    path: campaignPath + "/boards/tasks/[taskId]", method: "PATCH", ...write, tables: boardTables,
    prepare: updateWork("task", { ...version, title: "Synthetic amended task" }),
  },
  {
    path: campaignPath + "/boards/tasks/[taskId]", method: "DELETE", ...write, tables: boardTables,
    prepare: updateWork("task", version),
  },
  {
    path: campaignPath + "/boards/milestones", method: "POST", ...write, status: 201, tables: boardTables,
    prepare: (_, records) => ({ ...campaign(records), body: milestone }),
  },
  {
    path: campaignPath + "/boards/milestones/[milestoneId]", method: "PATCH", ...write, tables: boardTables,
    prepare: updateWork("milestone", { ...version, reached: true }),
  },
  {
    path: campaignPath + "/boards/milestones/[milestoneId]", method: "DELETE", ...write, tables: boardTables,
    prepare: updateWork("milestone", version),
  },
  {
    path: campaignPath + "/budget", method: "GET", ...read, foreign: foreignCampaign,
    prepare: (_, records) => ({ ...campaign(records),
      // The other ministry's amount as the answer would write it: the bare digits can occur by chance inside a random id.
      excluded: [...campaign(records).excluded, '"8829"'] }),
    verify: (text, _, actor) => {
      const result = JSON.parse(text);
      expect(result.totals).toMatchObject({ spentCents: "7301", expenseCount: 1 });
      if (actor.label === "owner" || actor.label === "admin") {
        expect(result.expenses).toMatchObject([{ description: localTitle, amountCents: "7301" }]);
      } else {
        expect(result.expenses).toBeNull();
        expect(result.raisedCents).toBeNull();
      }
    },
  },
  {
    path: campaignPath + "/budget/lines", method: "POST", ...manage, status: 201, tables: [campaignBudgetLines],
    prepare: async (fixture, records) => ({
      ...campaign(records), params: { campaignId: await newCampaign(fixture) },
      body: { category: "venue", plannedCents: "5000" },
    }),
  },
  {
    path: campaignPath + "/budget/lines/[lineId]", method: "PATCH", ...manage, tables: [campaignBudgetLines],
    prepare: updateBudget("line", { ...version, plannedCents: "5200" }),
  },
  {
    path: campaignPath + "/budget/lines/[lineId]", method: "DELETE", ...manage, tables: [campaignBudgetLines],
    prepare: updateBudget("line", version),
  },
  {
    path: campaignPath + "/budget/expenses", method: "POST", staff: managers, denied: 403, status: 201, tables: [ministryExpenses],
    prepare: async (fixture, records) => ({
      ...campaign(records), params: { campaignId: await newCampaign(fixture) }, body: expense,
    }),
  },
  {
    path: campaignPath + "/budget/expenses/[expenseId]", method: "PATCH", staff: managers, denied: 403, tables: [ministryExpenses],
    prepare: updateBudget("expense", { ...version, description: "Synthetic amended expense" }),
  },
  {
    path: campaignPath + "/budget/expenses/[expenseId]", method: "DELETE", staff: managers, denied: 403, tables: [ministryExpenses],
    prepare: updateBudget("expense", version),
  },
  {
    path: campaignPath + "/budget/transactions", method: "GET", staff: managers, denied: 403, prepare: ownCampaign, foreign: foreignCampaign,
    verify: (text) => { const result = JSON.parse(text); expect(result.currency).toBe("USD"); expect(Array.isArray(result.transactions)).toBe(true); },
  },
  {
    path: campaignPath + "/budget/plan", method: "PUT", ...manage, tables: [campaignBudgetLines],
    prepare: async (fixture, records) => ({
      ...campaign(records), params: { campaignId: await newCampaign(fixture) },
      body: { set: [{ category: "venue", plannedCents: "5000", version: null }], remove: [] },
    }),
  },
  { path: campaignPath + "/team", method: "GET", ...read, prepare: ownCampaign, foreign: foreignCampaign, verify: campaignIsVisible },
  {
    path: campaignPath + "/team", method: "POST", staff: managers, denied: 403, tables: [volunteers, campaignDraftInvitations],
    prepare: async (fixture) => {
      const { db, people } = fixture;
      const { id, version } = await newDraft(fixture);
      const named = await saveDraftStep(db, people.owner, people.tenant, id, { version, step: "basics", data: { name: localTitle } });
      const complete = await saveDraftStep(db, people.owner, people.tenant, id, { version: named.version, step: "place", data: place });
      const { campaignId } = await finishDraft(db, people.owner, people.tenant, id, { version: complete.version });
      return { params: { campaignId }, body: { action: "add", userId: people.member, department: "campaign_leadership" } };
    },
  },
  { path: campaignPath + "/checklist", method: "GET", ...write, prepare: ownCampaign },
  {
    path: campaignPath + "/checklist", method: "PUT", ...write, tables: [campaignChecklistItems],
    prepare: (_, records) => ({ ...campaign(records), body: { item: "confirm_venues", done: true } }),
  },
  {
    path: campaignPath, method: "PATCH", ...manage, tables: [campaigns],
    prepare: async (fixture, records) => ({
      ...campaign(records), params: { campaignId: await newCampaign(fixture) },
      body: { name: "Renamed", description: null, place: "Riverside Park", startDate: "2027-05-04", endDate: "2027-05-10", timeZone: "America/New_York" },
    }),
  },
  {
    path: campaignPath + "/status", method: "POST", ...manage, tables: [campaigns],
    prepare: async (fixture, records) => ({
      ...campaign(records), params: { campaignId: await newCampaign(fixture) }, body: { status: "active" },
    }),
  },
  {
    path: campaignPath + "/tools", method: "PUT", ...manage, tables: [campaigns],
    prepare: async (fixture, records) => ({
      ...campaign(records), params: { campaignId: await newCampaign(fixture) }, body: { modules: ["tasks_boards"] },
    }),
  },
  {
    path: campaignPath + "/archive", method: "POST", staff: managers, denied: 403, tables: [campaigns],
    prepare: async (fixture, records) => ({
      ...campaign(records), params: { campaignId: await newCampaign(fixture) }, body: { archived: true },
    }),
  },
  { path: campaignPath + "/follow-up", method: "GET", ...followup, prepare: ownCampaign },
  {
    path: campaignPath + "/follow-up", method: "PATCH", ...followup, tables: [campaignFollowupTeam],
    prepare: (fixture, records) => ({
      ...campaign(records), body: { userId: fixture.people.member, member: true },
    }),
  },
  { path: campaignPath + "/connect-metrics", method: "GET", ...followup, prepare: ownCampaign },
  { path: campaignPath + "/links", method: "GET", ...read, prepare: ownCampaign, foreign: foreignCampaign },
  { path: campaignPath + "/report", method: "GET", ...read, prepare: ownCampaign, foreign: foreignCampaign },
  { path: campaignPath + "/report", method: "POST", ...write, tables: [campaignReports], prepare: (_, records) => ({ ...campaign(records), body: { action: "start" } }) },
  {
    // Adding needs campaigns:write and the right to read what is linked, a person record here: a Projects grant alone reads no person, so no grant passes.
    path: campaignPath + "/links", method: "PUT", ...write, grants: ["campaigns"], tables: [campaignLinks],
    prepare: async ({ db, people }, records) => ({
      ...campaign(records), body: { kind: "person", targetId: (await createContact(db, people.owner, people.tenant, { name: localTitle })).id, linked: true },
    }),
  },
  {
    path: "/drafts", method: "GET", ...read, prepare: draft,
    verify: (text, records, actor) => {
      if (actor.label === "viewer" || actor.level === "view") expect(JSON.parse(text).drafts).toEqual([]);
      else expect(text).toContain(records.ownDraft);
    },
  },
  { path: "/drafts", method: "POST", ...write, status: 201, tables: draftTables, prepare: () => ({ body: { type: "conference" } }) },
  {
    path: "/drafts/[draftId]", method: "GET", ...read, staff: writers, grants: ["campaigns", "manage"],
    deniedFor: (actor) => actor.label === "viewer" || (actor.area === "campaigns" && actor.level === "view") ? 404 : undefined,
    prepare: draft, verify: (text, records) => expect(JSON.parse(text).id).toBe(records.ownDraft),
  },
  {
    path: "/drafts/[draftId]", method: "PATCH", ...write, tables: draftTables,
    prepare: async (fixture) => ({
      params: { draftId: (await newDraft(fixture)).id }, body: { ...version, step: "basics", data: { name: localTitle } },
    }),
  },
  {
    path: "/drafts/[draftId]/discard", method: "POST", ...manage, tables: draftTables,
    deniedFor: (actor) => actor.label === "viewer" || (actor.area === "campaigns" && actor.level === "view") ? 404 : undefined,
    prepare: async (fixture) => ({ params: { draftId: (await newDraft(fixture)).id }, body: version }),
  },
  {
    path: "/drafts/[draftId]/finish", method: "POST", ...write, tables: [...draftTables, campaigns, taskProjects, volunteerRoles, volunteers],
    prepare: async (fixture) => {
      const { id, version } = await newDraft(fixture);
      const { db, people } = fixture;
      const named = await saveDraftStep(db, people.owner, people.tenant, id, { version, step: "basics", data: { name: localTitle } });
      const complete = await saveDraftStep(db, people.owner, people.tenant, id, { version: named.version, step: "place", data: place });
      return { params: { draftId: id }, body: { version: complete.version } };
    },
  },
  {
    path: "/drafts/[draftId]/invitations", method: "POST", ...write, status: 201, tables: [campaignDraftInvitations],
    prepare: async (fixture) => ({
      params: { draftId: (await newDraft(fixture)).id },
      body: { department: "campaign_leadership", role: "member", userId: fixture.people.member },
    }),
  },
  {
    path: "/drafts/[draftId]/invitations/[invitationId]/revoke", method: "POST", ...write, tables: [campaignDraftInvitations],
    prepare: async (fixture) => {
      const { id } = await newDraft(fixture);
      const { db, people } = fixture;
      const invite = await inviteToDraft(db, people.owner, people.tenant, id,
        { department: "campaign_leadership", role: "member", userId: people.member }, async () => {});
      return { params: { draftId: id, invitationId: invite.id } };
    },
  },
]);
