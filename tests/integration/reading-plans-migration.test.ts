import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));
// 0316 moves what people had read from day numbers to day ids: a draft edited since approval still points each read day at the right one.
let f: Awaited<ReturnType<typeof testDatabase>>;
const tenant = "00000000-0000-4000-8000-000000000316", plan = "00000000-0000-4000-8000-000000000317";
const day = (chapter: number) => ({ passages: [{ book: "ROM", chapter }] });

beforeAll(async () => {
  f = await testDatabase({ beforeReadingPlanDesignMigration: async (admin) => {
    for (const user of ["mig-owner", "mig-half", "mig-all"]) await admin.query("insert into users(id,name,email) values ($1,$1,$2)", [user, user + "@example.invalid"]);
    await admin.query("insert into workspaces (tenant_id, name, created_by) values ($1, 'Synthetic Fellowship', 'mig-owner')", [tenant]);
    // Two approved days; the ministry's draft has since put a new one in front.
    await admin.query("select set_config('app.reading_plans', 'on', false)");
    await admin.query("insert into reading_plans (tenant_id, id, draft, published, status) values ($1, $2, $3, $4, 'approved')",
      [tenant, plan, JSON.stringify({ title: "Before", days: [day(9), day(1), day(2)] }), JSON.stringify({ title: "Before", days: [day(1), day(2)] })]);
    await admin.query("select set_config('app.reading_plans', '', false)");
    for (const [user, done] of [["mig-half", "{2}"], ["mig-all", "{1,2}"]]) {
      await admin.query("select set_config('app.user_id', $1, false)", [user]);
      await admin.query("insert into personal_reading_plans (user_id, plan_id, done) values ($1, $2, $3)", [user, plan, done]);
    }
    await admin.query("select set_config('app.user_id', '', false)");
  } });
}, 240_000);
afterAll(async () => { await f?.close(); });

describe("0316 reading plan days", () => {
  it("gives every day an id, the same for the same day in the draft and the approved copy, and carries progress over", async () => {
    await f.admin.query("select set_config('app.reading_plans', 'on', false)");
    const { rows: [stored] } = await f.admin.query("select draft, published from reading_plans where id = $1", [plan]);
    await f.admin.query("select set_config('app.reading_plans', '', false)");
    const published = stored.published.days.map((item: { id: string }) => item.id), draft = stored.draft.days.map((item: { id: string }) => item.id);
    expect(new Set(draft).size).toBe(3);
    expect(draft.slice(1)).toEqual(published);
    const read = async (user: string) => {
      await f.admin.query("select set_config('app.user_id', $1, false)", [user]);
      const { rows: [row] } = await f.admin.query("select done_days, finished_at from personal_reading_plans where user_id = $1", [user]);
      return row;
    };
    expect(await read("mig-half")).toMatchObject({ done_days: [published[1]], finished_at: null });
    const all = await read("mig-all");
    expect(all.done_days).toEqual(published);
    expect(all.finished_at).not.toBeNull();
  });
});
