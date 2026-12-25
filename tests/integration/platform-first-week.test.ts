import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { containedSteps, reportedStepIds, stepIds } from "../../src/lib/first-steps";
import { firstWeekTotals, totalsReportEnabled } from "../../src/server/platform/first-week";
import { createWorkspace } from "../../src/server/workspaces";
import { passSecondCheck } from "../staff-check";

// U09-07 totals report: counts only, groups under ten never shown or worked out, a month counted once and then fixed, Harvest staff only, each opening logged. Synthetic rows.
let f: Awaited<ReturnType<typeof testDatabase>>;
const staff = "totals-staff", owner = "totals-owner", member = "totals-member";
/** How many months back the newest countable month is: the newest that ended at least 30 days ago. */
const newest = (() => { const now = new Date(), then = new Date(now.getTime() - 30 * 86_400_000); return (now.getUTCFullYear() - then.getUTCFullYear()) * 12 + now.getUTCMonth() - then.getUTCMonth() + 1; })();
/** The middle of the `back`th month of the report (1 = the newest it counts), UTC. */
const monthsAgo = (back: number) => { const now = new Date(); return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (newest + back - 1), 15)); };
const key = (back: number) => monthsAgo(back).toISOString().slice(0, 7);

type Ministry = { done?: string[]; next?: string[]; hidden?: boolean };
async function ministries(back: number, list: Ministry[]) {
  for (const item of list) {
    const tenant = randomUUID();
    await f.admin.query("insert into workspaces (tenant_id,name,created_by,created_at) values ($1,'Synthetic ministry',$2,$3)", [tenant, owner, monthsAgo(back)]);
    await f.admin.query("insert into ministry_first_steps (tenant_id,goal,steps_done,next_steps,hidden_at) values ($1,null,$2,$3,$4)", [tenant,
      JSON.stringify(item.done ?? []), item.next ? JSON.stringify({ for: "skipped|church", steps: item.next }) : null, item.hidden ? new Date() : null]);
  }
}
const many = <T,>(n: number, value: T) => Array.from({ length: n }, () => value);
async function people(back: number, finished: number, skipped: number, neither: number) {
  let i = 0;
  for (const [kind, n] of [["finished", finished], ["skipped", skipped], ["neither", neither]] as const) for (let at = 0; at < n; at++) {
    const id = `p-${back}-${kind}-${i++}`;
    await f.admin.query("insert into users (id,name,email,created_at) values ($1,'Synthetic',$2,$3)", [id, `${id}@example.test`, monthsAgo(back)]);
    if (kind !== "neither") await f.admin.query(`insert into user_profiles (user_id, ${kind === "finished" ? "onboarding_completed_at" : "onboarding_skipped_at"}) values ($1, now())`, [id]);
  }
}
async function stopped(back: number, step: string, n: number, from = 0) {
  for (let at = from; at < from + n; at++) {
    const id = `stopped-${back}-${step}-${at}`;
    await f.admin.query("insert into users (id,name,email,created_at) values ($1,'Synthetic',$2,$3)", [id, `${id}@example.test`, monthsAgo(9)]);
    await f.admin.query("insert into onboarding_resume (user_id, step, updated_at) values ($1, $2, $3)", [id, step, monthsAgo(back)]);
  }
}
const month = async (back: number) => (await firstWeekTotals(f.db, staff)).months.find((item) => item.month === key(back))!;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  await f.db.insert(users).values([staff, owner, member].map((id) => ({ id, name: id, email: `${id}@example.test`, emailVerified: true })));
  await f.admin.query("select public.platform_staff_grant($1, 'helper', 'ops@harvest')", [staff]);
  // Nine, ten and eleven ministries in three months; then the shapes that would let a small group be worked out.
  await ministries(1, many(9, { done: ["people"] }));
  await ministries(2, [...many(10, { done: ["people", "page"], next: ["page"], hidden: false }), { done: [] }]);
  await ministries(3, [...many(11, { done: ["people"], next: ["form", "team"] }), ...many(10, { done: [] })]);
  // Month 4: 25 ministries, 21 reached the second list, 12 finished it: 9 unfinished must not be computable. 3 hid it.
  await ministries(4, [...many(12, { done: ["form"], next: ["form"] }), ...many(9, { done: [], next: ["form"] }), ...many(3, { done: [], hidden: true }), { done: [] }]);
  await people(1, 12, 3, 12);
  await people(2, 10, 11, 10);
  await people(3, 4, 3, 2);
  await stopped(1, "goal", 10);
  await stopped(1, "plan", 9);
}, 180_000);
afterAll(async () => { await f?.close(); });

describe("the first week totals", () => {
  it("shows a group of ten or more and never one under ten", async () => {
    expect((await month(1)).ministries).toEqual({ created: "few", firstDone: "few", nextDone: "few", hid: "few", steps: Object.fromEntries(reportedStepIds.map((id) => [id, "few"])) });
    const eleven = (await month(2)).ministries;
    // Ten of eleven reached the second list: the one who did not would be worked out, so the ten is not shown.
    expect(eleven).toMatchObject({ created: 11, firstDone: "hidden", hid: "few" });
    expect(eleven.steps).toMatchObject({ people: "hidden", page: "hidden" });
    expect((await month(3)).ministries).toMatchObject({ created: 21, firstDone: 11, nextDone: "few", steps: { people: 11 } });
  });
  it("hides a number that would give away a smaller group inside a larger one", async () => {
    // 25 made, 21 reached the second list, 12 finished it: 21 is shown only if 4 cannot be worked out, so it is not; 12 leaves 13 and stays.
    expect((await month(4)).ministries).toMatchObject({ created: 25, firstDone: "hidden", nextDone: 12, hid: "few" });
  });
  it("shows the people split only when all three parts are ten or more", async () => {
    expect((await month(1)).people).toEqual({ accounts: 27, finished: "hidden", skipped: "few" });
    expect((await month(2)).people).toEqual({ accounts: 31, finished: 10, skipped: 11 });
    expect((await month(3)).people).toEqual({ accounts: "few", finished: "few", skipped: "few" });
  });
  it("counts where unfinished setups stopped, and gives only months that ended 30 days ago", async () => {
    const totals = await firstWeekTotals(f.db, staff);
    expect(totals.months[0].unfinished).toEqual({ type: "few", goal: 10, name: "few", plan: "few" });
    expect(totals.months.map((item) => item.month)).toEqual([1, 2, 3, 4, 5, 6].map(key));
    expect(totals.months[0].month < new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 7)).toBe(true);
    // Counts only: no name, address or id of anyone or anything.
    expect(JSON.stringify(totals)).not.toMatch(/Synthetic|example\.test|totals-|[0-9a-f]{8}-[0-9a-f]{4}/);
  });
  it("never changes a counted month, so two openings cannot be compared", async () => {
    const before = await firstWeekTotals(f.db, staff);
    // One ministry reaches the second list and finishes it, one person finishes a profile, one account is deleted, one more stops in setup.
    await f.admin.query("update ministry_first_steps set next_steps = '{\"for\":\"skipped|church\",\"steps\":[]}', steps_done = '[\"people\",\"form\"]' where tenant_id = (select w.tenant_id from workspaces w join ministry_first_steps s using (tenant_id) where w.created_at = $1 and s.next_steps is null limit 1)", [monthsAgo(3)]);
    await f.admin.query("insert into user_profiles (user_id, onboarding_completed_at) values ('p-3-neither-7', now())");
    await f.admin.query("update users set email = 'deleted-1@deleted.invalid' where id = 'p-2-finished-0'");
    await stopped(1, "goal", 1, 10);
    await ministries(5, many(12, { done: ["people"] }));
    expect(await firstWeekTotals(f.db, staff)).toEqual(before);
    await expect(f.admin.query("select count(*)::int as n from platform_first_week_months")).resolves.toMatchObject({ rows: [{ n: 6 }] });
  });
  it("gives the same two answers around one new ministry, and a counted month cannot be written again", async () => {
    await f.admin.query("delete from platform_first_week_months where month = $1", [`${key(6)}-01`]);
    await ministries(6, [...many(11, { done: ["people"] }), ...many(10, { done: [] })]);
    expect((await month(6)).ministries).toMatchObject({ created: 21, steps: { people: 11 } });
    const first = await firstWeekTotals(f.db, staff);
    const counted = async () => (await f.admin.query("select counted_at from platform_first_week_months order by month")).rows;
    const at = await counted();
    await ministries(6, [{ done: ["people"] }]);
    expect(await firstWeekTotals(f.db, staff)).toEqual(first);
    expect(await counted()).toEqual(at);
    const app = await f.pool.connect();
    try {
      for (const write of ["insert into platform_first_week_months (month, totals) values ('2000-01-01', '{}')", "update platform_first_week_months set totals = '{}'", "delete from platform_first_week_months"]) {
        await app.query("begin");
        await app.query("select set_config('app.first_week_totals', 'on', true)");
        await expect(app.query(write), write).rejects.toThrow(/permission denied/);
        await app.query("rollback");
      }
    } finally { app.release(); }
  });
  it("shows two groups of 13 and 11 that overlap only as separate steps, never a contained one", async () => {
    await f.admin.query("delete from platform_first_week_months where month = $1", [`${key(5)}-01`]);
    await f.admin.query("delete from workspaces where created_at = $1", [monthsAgo(5)]);
    await ministries(5, [...many(11, { done: ["community", "post", "secondPost"] }), ...many(2, { done: ["community", "post"] }), ...many(12, { done: [] })]);
    const { steps } = (await month(5)).ministries;
    expect(steps).toMatchObject({ community: 13 });
    expect(steps).not.toHaveProperty("post");
    expect(steps).not.toHaveProperty("secondPost");
  });
  it("leaves out every step that can only be done inside another, and answers for every other one", async () => {
    const { steps } = (await month(1)).ministries;
    expect(Object.keys(steps).sort()).toEqual([...reportedStepIds].sort());
    expect(reportedStepIds).toHaveLength(stepIds.length - Object.keys(containedSteps).length);
    for (const [inner, outer] of Object.entries(containedSteps)) { expect(steps, inner).not.toHaveProperty(inner); expect(stepIds).toContain(outer); }
    // A step nobody did reads like a small group, not like zero.
    expect(steps.course).toBe("few");
  });
  it("does not count deleted accounts", async () => {
    await f.admin.query("delete from platform_first_week_months where month = $1", [`${key(2)}-01`]);
    expect((await month(2)).people.accounts).toBe(30);
  });
  it("is for active Harvest staff only, and logs each opening", async () => {
    const mine = (await createWorkspace(f.db, member, "Another ministry", "church")).tenantId;
    expect(mine).toBeTruthy();
    for (const person of [owner, member, "nobody"]) await expect(firstWeekTotals(f.db, person)).rejects.toMatchObject({ cause: { message: expect.stringContaining("not staff") } });
    const count = async () => (await f.admin.query("select count(*)::int as n from platform_staff_audit where action = 'totals.first_week' and actor_id = $1", [staff])).rows[0].n as number;
    const before = await count();
    await firstWeekTotals(f.db, staff);
    expect(await count()).toBe(before + 1);
    await f.admin.query("select public.platform_staff_revoke($1, 'ops@harvest')", [staff]);
    await expect(firstWeekTotals(f.db, staff)).rejects.toMatchObject({ cause: { message: expect.stringContaining("not staff") } });
  });
  it("leaves no read open behind it and cannot be reached without the function", async () => {
    await f.admin.query("select public.platform_staff_grant($1, 'helper', 'ops@harvest')", [staff]);
    const client = await f.pool.connect();
    try {
      await client.query("begin");
      await client.query("select set_config('app.user_id', $1, true)", [staff]);
      await client.query("select public.platform_first_week_totals()");
      await expect(client.query("select 1 from platform_first_week_months")).rejects.toThrow(/permission denied/);
    } finally { await client.query("rollback"); client.release(); }
    const again = await f.pool.connect();
    try {
      await again.query("begin");
      await again.query("select set_config('app.user_id', $1, true)", [staff]);
      await again.query("select public.platform_first_week_totals()");
      expect((await again.query("select current_setting('app.first_week_totals', true) as flag")).rows[0].flag).toBe("");
      // Setting the flag by hand opens nothing to the app role: the policies belong to the function's owner.
      await again.query("select set_config('app.first_week_totals', 'on', true)");
      expect((await again.query("select count(*)::int as n from ministry_first_steps")).rows[0].n).toBe(0);
      await expect(again.query("select public.first_week_cell(3, true)")).rejects.toThrow(/permission denied/);
    } finally { await again.query("rollback"); again.release(); }
  });
  it("is off unless its own switch says enabled", () => {
    for (const env of [{}, { HARVEST_TOTALS_REPORT: "1" }, { HARVEST_TOTALS_REPORT: "disabled" }, { NODE_ENV: "development" }, { HARVEST_ENV: "staging" }]) expect(totalsReportEnabled(env)).toBe(false);
    expect(totalsReportEnabled({ HARVEST_TOTALS_REPORT: "enabled" })).toBe(true);
  });
});
