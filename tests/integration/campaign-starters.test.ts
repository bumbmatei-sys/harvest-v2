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

it("makes the project and only the tasks the plan has room for", async () => {
  const other = "starter-full-owner";
  await f.db.insert(users).values({ id: other, name: other, email: `${other}@example.invalid` });
  const space = (await createWorkspace(f.db, other, "Full starter fixture", "ministry_nonprofit")).tenantId;
  const client = await f.admin.connect();
  try {
    await client.query("select set_config('app.user_id', $1, false)", [other]);
    await client.query("insert into crm_tasks (tenant_id, title, created_by) select $1, 'Filler ' || n, $2 from generate_series(1, 49) n", [space, other]);
    await client.query("select set_config('app.user_id', '', false)");
  } finally { client.release(); }
  vi.stubEnv("HARVEST_PLAN_ENFORCEMENT", "enforced");
  try {
    const draft = (await createDraft(f.db, other, space, { type: "conference" }, "room-key")).draft;
    expect(draft.taskRoom).toBe(1);
    const named = await saveDraftStep(f.db, other, space, draft.id, { version: draft.version, step: "basics", data: { name: "Synthetic full conference" } });
    const placed = await saveDraftStep(f.db, other, space, draft.id, { version: named.version, step: "place",
      data: { country: "GB", cityRegion: "Lincoln", startDate: "2027-06-10", endDate: "2027-06-12", timeZone: "Europe/London", structure: "single" } });
    const done = await finishDraft(f.db, other, space, draft.id, { version: placed.version, starters: ["registration_opens", "invite_speakers", "volunteer_rota", "safety_check"] });
    const { rows } = await f.admin.query("select title from crm_tasks where campaign_id = $1 order by title", [done.campaignId]);
    expect(rows.map((row) => row.title)).toEqual(["Invite speakers", "Registration opens"]);
  } finally { vi.unstubAllEnvs(); }
});
