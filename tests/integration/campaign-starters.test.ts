import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { users } from "../../src/db/schema";
import { createDraft, finishDraft, saveDraftStep } from "../../src/server/campaign-wizard";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";

// U07 templates: the ticked starters are made by the finish, once, with due days counted back from the start date; a retry adds nothing.
const owner = "starter-owner";
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;

beforeAll(async () => {
  f = await testDatabase();
  await f.db.insert(users).values({ id: owner, name: owner, email: `${owner}@example.invalid` });
  tenant = (await createWorkspace(f.db, owner, "Starter fixture", "ministry_nonprofit")).tenantId;
}, 120_000);
afterAll(async () => { await f?.close(); });

it("creates only the ticked starters, once", async () => {
  const draft = (await createDraft(f.db, owner, tenant, { type: "conference" }, "starter-key")).draft;
  const named = (await saveDraftStep(f.db, owner, tenant, draft.id, { version: draft.version, step: "basics", data: { name: "Synthetic conference" } }));
  const placed = await saveDraftStep(f.db, owner, tenant, draft.id, { version: named.version, step: "place",
    data: { country: "GB", cityRegion: "Lincoln", startDate: "2027-06-10", endDate: "2027-06-12", timeZone: "Europe/London", structure: "single" } });
  const body = { version: placed.version, starters: ["registration_opens", "invite_speakers", "not_a_starter"] };
  const done = await finishDraft(f.db, owner, tenant, draft.id, body);
  const again = await finishDraft(f.db, owner, tenant, draft.id, body);
  expect(again.campaignId).toBe(done.campaignId);
  const { rows } = await f.admin.query("select title, is_milestone, (due_at at time zone 'UTC')::date::text as due, project_id is not null as on_board from crm_tasks where campaign_id = $1 order by title", [done.campaignId]);
  expect(rows).toEqual([
    { title: "Invite speakers", is_milestone: false, due: "2027-03-12", on_board: true },
    { title: "Registration opens", is_milestone: true, due: "2027-04-11", on_board: true },
  ]);
});
