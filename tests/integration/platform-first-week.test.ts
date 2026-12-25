import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { firstWeekTotals, totalsReportEnabled } from "../../src/server/platform/first-week";
import { createWorkspace } from "../../src/server/workspaces";

// U09-07 totals report: counts only, groups under ten never shown or worked out, Harvest staff only, each opening logged. Synthetic rows.
let f: Awaited<ReturnType<typeof testDatabase>>;
const staff = "totals-staff", owner = "totals-owner", member = "totals-member";
/** The middle of the month `back` months before this one, UTC. */
const monthsAgo = (back: number) => { const now = new Date(); return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 15)); };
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
const month = async (back: number) => (await firstWeekTotals(f.db, staff)).months.find((item) => item.month === key(back))!;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([staff, owner, member].map((id) => ({ id, name: id, email: `${id}@example.test`, emailVerified: true })));
  await f.admin.query("select public.platform_staff_grant($1, 'reviewer', 'ops@harvest')", [staff]);
  // Nine, ten and eleven ministries in three months; then the shapes that would let a small group be worked out.
  await ministries(1, many(9, { done: ["people"] }));
  await ministries(2, [...many(10, { done: ["people", "page"], next: ["page"], hidden: false }), { done: [] }]);
  await ministries(3, [...many(11, { done: ["people"], next: ["form", "team"] }), ...many(10, { done: [] })]);
  // Month 4: 25 ministries, 21 reached the second list, 12 finished it: 9 unfinished must not be computable. 3 hid it.
  await ministries(4, [...many(12, { done: ["form"], next: ["form"] }), ...many(9, { done: [], next: ["form"] }), ...many(3, { done: [], hidden: true }), { done: [] }]);
  await people(1, 12, 3, 12);
  await people(2, 10, 11, 10);
  await people(3, 4, 3, 2);
  for (let at = 0; at < 10; at++) {
    const id = `stopped-${at}`;
    await f.admin.query("insert into users (id,name,email,created_at) values ($1,'Synthetic',$2,$3)", [id, `${id}@example.test`, monthsAgo(9)]);
    await f.admin.query("insert into onboarding_resume (user_id, step) values ($1, 'goal')", [id]);
  }
}, 180_000);
afterAll(async () => { await f?.close(); });

describe("the first week totals", () => {
  it("shows a group of ten or more and never one under ten", async () => {
    expect((await month(1)).ministries).toEqual({ created: "few", firstDone: "few", nextDone: "few", hid: "few", steps: { people: "few" } });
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
  it("counts where unfinished setups stopped, and gives six completed months only", async () => {
    const totals = await firstWeekTotals(f.db, staff);
    expect(totals.unfinished).toEqual({ type: "few", goal: 10, name: "few", plan: "few" });
    expect(totals.months.map((item) => item.month)).toEqual([1, 2, 3, 4, 5, 6].map(key));
    // Counts only: no name, address or id of anyone or anything.
    expect(JSON.stringify(totals)).not.toMatch(/Synthetic|example\.test|totals-|[0-9a-f]{8}-[0-9a-f]{4}/);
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
    await f.admin.query("select public.platform_staff_grant($1, 'reviewer', 'ops@harvest')", [staff]);
    const client = await f.pool.connect();
    try {
      await client.query("begin");
      await client.query("select set_config('app.user_id', $1, true)", [staff]);
      await client.query("select public.platform_first_week_totals()");
      expect((await client.query("select current_setting('app.first_week_totals', true) as flag")).rows[0].flag).toBe("");
      // Setting the flag by hand opens nothing to the app role: the policies belong to the function's owner.
      await client.query("select set_config('app.first_week_totals', 'on', true)");
      expect((await client.query("select count(*)::int as n from ministry_first_steps")).rows[0].n).toBe(0);
      await expect(client.query("select public.first_week_cell(3, true)")).rejects.toThrow(/permission denied/);
    } finally { await client.query("rollback"); client.release(); }
  });
  it("is off unless its own switch says enabled", () => {
    for (const env of [{}, { HARVEST_TOTALS_REPORT: "1" }, { HARVEST_TOTALS_REPORT: "disabled" }, { NODE_ENV: "development" }, { HARVEST_ENV: "staging" }]) expect(totalsReportEnabled(env)).toBe(false);
    expect(totalsReportEnabled({ HARVEST_TOTALS_REPORT: "enabled" })).toBe(true);
  });
});
