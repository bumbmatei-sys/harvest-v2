import { beforeAll, expect, it } from "vitest";
import { origin, setupRoleMatrix } from "../helpers/role-matrix/fixture";
import { GET } from "@/app/api/account/activity/route";
import { listPersonalActivity } from "@/server/personal-activity";

let fixture: Awaited<ReturnType<typeof setupRoleMatrix>>;
const first = "00000000-0000-4000-8000-000000000001";
const second = "00000000-0000-4000-8000-000000000002";
const at = "2026-03-02T00:00:00.000Z";
const late = "2026-03-02T23:59:59.999Z";

beforeAll(async () => {
  fixture = await setupRoleMatrix();
  const { admin, people: { owner, tenant } } = fixture;
  await admin.query(`insert into personal_notes (user_id,id,title,body,updated_at)
    values ($1,$2,'private title','private body',$4), ($1,$3,'','private body',$4)`, [owner, second, first, at]);
  await admin.query(`insert into personal_prayers (user_id,id,title,body,updated_at)
    values ($1,$2,'private prayer','private request',$3)`, [owner, first, at]);
  await admin.query(`insert into personal_reminders (user_id,id,title,due_on,updated_at)
    values ($1,$2,'private reminder','2026-05-01',$3)`, [owner, first, late]);
  await admin.query("insert into church_directory_entries (tenant_id) values ($1) on conflict do nothing", [tenant]);
  await admin.query("insert into church_follows (user_id,tenant_id,created_at) values ($1,$2,'2026-03-01T12:00:00Z')", [owner, tenant]);
}, 120_000);

async function get(query = "", actor = "owner", status = 200) {
  const cookie = fixture.actors.find(a => a.label === actor)?.cookie;
  const response = await GET(new Request(`${origin}/api/account/activity?${query}`, { headers: cookie ? { cookie } : {} }));
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(response.status).toBe(status);
  return response.json();
}

it("returns only safe metadata in timestamp, type and ID order, isolated even from a ministry admin", async () => {
  expect(await get()).toEqual({ activity: [
    { type: "reminder", id: first, title: "Reminder", occurredAt: late, href: "/account/calendar" },
    { type: "note", id: first, title: "Note", occurredAt: at, href: "/account/notes" },
    { type: "note", id: second, title: "Note", occurredAt: at, href: "/account/notes" },
    { type: "prayer", id: first, title: "Prayer", occurredAt: at, href: "/account/prayer" },
    { type: "church", id: fixture.people.tenant, title: "Followed church", occurredAt: "2026-03-01T12:00:00.000Z", href: "/account/churches" },
  ] });
  expect(await get("", "admin")).toEqual({ activity: [] });
});

it("filters inclusive UTC days and type before applying the global limit", async () => {
  const { activity } = await get();
  expect(await get("from=2026-03-02&to=2026-03-02")).toEqual({ activity: activity.slice(0, 4) });
  expect(await get("to=2026-03-01")).toEqual({ activity: activity.slice(4) });
  expect(await get("from=2026-03-03")).toEqual({ activity: [] });
  expect(await get("type=note&limit=1")).toEqual({ activity: [activity[1]] });
  expect(await get("limit=2")).toEqual({ activity: activity.slice(0, 2) });
});

it.each(["type=other", "from=2026-02-29", "to=bad", "from=2026-03-02&to=2026-03-01",
  "limit=0", "limit=1.5", "limit=101", "limit=2&limit=2", "type=note&type=church", "userId=other", "__proto__=x"])(
  "rejects invalid query %s", async query => { await get(query, "owner", 400); },
);

it("authenticates before parsing query keys", async () => {
  await get("unknown=x&limit=1&limit=2", "signed out", 401);
});

it("defaults to 50 and allows up to 100 items", async () => {
  const { admin, db, people: { viewer } } = fixture;
  await admin.query("insert into personal_notes (user_id,title,body) select $1,'','' from generate_series(1,101)", [viewer]);
  expect(await listPersonalActivity(db, viewer)).toHaveLength(50);
  expect(await listPersonalActivity(db, viewer, { limit: 100 })).toHaveLength(100);
});
