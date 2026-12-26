import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { withUser } from "../../src/server/tenancy";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { addPicture, myPicture, myReport, sendReport } from "../../src/server/help";
import { staffPublish, staffReport } from "../../src/server/help-staff";
import { seedPeople, noNetwork } from "./social-layer-fixture";
import { passSecondCheck } from "../staff-check";

// Help (0392): only the sender and Harvest staff reach a report; the database counts the limits and writes the notices.
vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
let p: Awaited<ReturnType<typeof seedPeople>>;
let spy: ReturnType<typeof noNetwork>;
const as = <T>(user: string, query: ReturnType<typeof sql>) => withUser(f.db, user, async (tx) => (await tx.execute(query)).rows as T[]);
const failed = (promise: Promise<unknown>) => promise.then(() => "", (error: { cause?: { message?: string }; message?: string }) => error.cause?.message ?? error.message ?? "failed");
const send = (user: string, body = "The save button does nothing", key = crypto.randomUUID()) =>
  as<{ id: string }>(user, sql`insert into help_reports(user_id, client_key, kind, body) values (${user}, ${key}, 'problem', ${body}) on conflict (user_id, client_key) do nothing returning id`);
let staff: string, admin: string;

beforeAll(async () => {
  spy = noNetwork();
  f = await testDatabase({ migrationOwner: true });
  await passSecondCheck(f.admin);
  p = await seedPeople(f, "help");
  staff = p.viewer; admin = p.outsider;
  await f.admin.query("insert into platform_staff(user_id, role, granted_by) values ($1,'helper','test'), ($2,'admin','test')", [staff, admin]);
}, 240_000);
afterAll(async () => { expect(spy).not.toHaveBeenCalled(); spy?.mockRestore(); await f?.close(); });

it("shows a report to its sender and to staff, and to nobody else", async () => {
  const key = crypto.randomUUID(), [{ id }] = await send(p.member, "Pages do not open", key);
  expect(await send(p.member, "Pages do not open", key)).toEqual([]);
  await as(p.member, sql`insert into help_messages(report_id, author_id, body) values (${id}, ${p.member}, 'Still the same today')`);
  await as(p.member, sql`insert into help_pictures(report_id, bytes) values (${id}, ${Buffer.from("picture")})`);
  // The ministry's owner, another member and a signed-out visitor see nothing.
  for (const other of [p.owner, "nobody"]) {
    for (const table of ["help_reports", "help_messages"]) expect(await as(other, sql.raw(`select * from ${table}`))).toEqual([]);
    expect(await as(other, sql`select id from help_pictures`)).toEqual([]);
    expect(await as(other, sql`select help_own_picture((select ${id}::uuid)) as v`)).toEqual([{ v: null }]);
  }
  expect(await as(p.owner, sql`select * from help_reports`)).toEqual([]);
  expect(await failed(as(p.owner, sql`insert into help_messages(report_id, author_id, body) values (${id}, ${p.owner}, 'mine now')`))).toContain("row-level security");
  // The app role cannot read picture bytes, answer as staff or change a state, even for its own report.
  expect(await failed(as(p.member, sql`select bytes from help_pictures`))).toContain("permission denied");
  expect(await failed(as(p.member, sql`update help_reports set state='fixed'`))).toContain("permission denied");
  expect(await failed(as(p.member, sql`select help_staff_list(null)`))).toContain("not staff");
  expect(await failed(as(p.owner, sql`select help_staff_report(${id}::uuid)`))).toContain("not staff");
  const [{ v: list }] = await as<{ v: { id: string; ministries: number; sender?: string }[] }>(staff, sql`select help_staff_list(null) as v`);
  expect(list).toEqual([expect.objectContaining({ id, ministries: 1 })]);
  expect(JSON.stringify(list)).not.toContain(p.member);
  const [{ v: open }] = await as<{ v: { sender: string; pictures: { id: string }[] } }>(staff, sql`select help_staff_report(${id}::uuid) as v`);
  expect(open.sender).toBeTruthy();
  await as(staff, sql`select help_staff_picture(${open.pictures[0].id}::uuid)`);
  await as(staff, sql`select help_staff_answer(${id}::uuid, 'Thank you. We are on it.', 'working')`);
  expect(await as(p.member, sql`select kind from help_notices order by kind`)).toEqual([{ kind: "answer" }, { kind: "state" }]);
  expect(await as(p.owner, sql`select * from help_notices`)).toEqual([]);
  await as(staff, sql`select help_staff_remove('picture', ${open.pictures[0].id}::uuid)`);
  expect(await as(p.member, sql`select removed_at is not null as removed from help_pictures`)).toEqual([{ removed: true }]);
  const log = await f.admin.query("select action from platform_staff_audit where action like 'help.%' order by action");
  expect(log.rows.map((row) => row.action)).toEqual(expect.arrayContaining(["help.answer", "help.list", "help.open", "help.picture", "help.remove", "help.state"]));
});

it("counts ten reports a day, three pictures a report, and one 'me too' a person; publishing is for admins", async () => {
  for (let n = 0; n < 9; n++) expect(await send(p.member)).toHaveLength(1);
  expect(await failed(send(p.member))).toContain("help_limit");
  const [{ id }] = await send(p.owner);
  for (let n = 0; n < 3; n++) await as(p.owner, sql`insert into help_pictures(report_id, bytes) values (${id}, ${Buffer.from("x")})`);
  expect(await failed(as(p.owner, sql`insert into help_pictures(report_id, bytes) values (${id}, ${Buffer.from("x")})`))).toContain("help_limit");
  expect(await failed(as(staff, sql`select help_staff_publish('issue', null, 'Pictures load slowly', '', 'working', true, null)`))).toContain("not staff");
  const [{ v: issue }] = await as<{ v: string }>(admin, sql`select help_staff_publish('issue', null, 'Pictures load slowly', 'We are looking.', 'working', true, null) as v`);
  await as(admin, sql`select help_staff_publish('news', null, 'Draft', '', null, false, null)`);
  expect(await as(p.member, sql`select * from help_news`)).toEqual([]);
  // The staff list shows drafts too, to staff only.
  const [{ v: listed }] = await as<{ v: { news: { title: string; published: boolean }[] } }>(staff, sql`select help_staff_published() as v`);
  expect(listed.news).toEqual([expect.objectContaining({ title: "Draft", published: false })]);
  expect(await failed(as(p.member, sql`select help_staff_published()`))).toContain("not staff");
  await as(p.member, sql`insert into help_issue_votes(issue_id, user_id) values (${issue}, ${p.member})`);
  expect(await failed(as(p.member, sql`insert into help_issue_votes(issue_id, user_id) values (${issue}, ${p.member})`))).toContain("duplicate key");
  const [{ v: known }] = await as<{ v: { count: number; mine: boolean }[] }>(p.owner, sql`select help_known_issues() as v`);
  expect(known).toEqual([expect.objectContaining({ count: 1, mine: false })]);
  expect(await as(p.owner, sql`select * from help_issue_votes`)).toEqual([]);
});

it("goes into the download and leaves with the account; fixed reports leave after twelve months", async () => {
  const [{ v }] = await as<{ v: unknown }>(p.member, sql`select account_export() as v`);
  expect(JSON.stringify(v)).toContain("Pages do not open");
  await f.admin.query("update help_reports set state='fixed', last_message_at=now()-interval '13 months' where user_id=$1", [p.owner]);
  expect((await f.admin.query("select help_purge() as n")).rows[0].n).toBe(1);
  expect((await f.admin.query("select count(*)::int as n from help_reports where user_id=$1", [p.owner])).rows[0].n).toBe(0);
});

it("answers the app plainly: own reports only, a picture that is not a plain WebP refused, and 404 for those who are not staff", async () => {
  const status = (promise: Promise<unknown>) => promise.then(() => 200, (error: { status?: number; name?: string }) => error.status ?? (error.name === "ZodError" ? 400 : 500));
  const input = { clientKey: crypto.randomUUID(), kind: "idea", topic: "services", text: "A darker evening theme" };
  const { id } = await sendReport(f.db, admin, input);
  expect((await sendReport(f.db, admin, input)).id).toBe(id);
  expect((await myReport(f.db, admin, id)).text).toBe("A darker evening theme");
  expect(await status(myReport(f.db, p.owner, id))).toBe(404);
  expect(await status(addPicture(f.db, admin, id, Buffer.from("not a picture")))).toBe(400);
  expect(await status(addPicture(f.db, p.owner, id, Buffer.from("not a picture")))).toBe(400);
  // From a browser that cannot write WebP: a clean JPEG or PNG is taken; one with a note in it, or too large a one, is not.
  const jpeg = (extra: number[] = [], edge = 16) => Buffer.from([0xff, 0xd8, ...extra, 0xff, 0xc0, 0, 11, 8, edge >> 8, edge & 255, edge >> 8, edge & 255, 1, 1, 0x11, 0, 0xff, 0xda, 0, 2, 0xff, 0xd9]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 16, 0, 0, 0, 16, 8, 2, 0, 0, 0, 0, 0, 0, 0]);
  expect(await status(addPicture(f.db, admin, id, jpeg([0xff, 0xfe, 0, 4, 1, 2])))).toBe(400);
  expect(await status(addPicture(f.db, admin, id, jpeg([], 4000)))).toBe(400);
  expect(await status(addPicture(f.db, admin, id, jpeg()))).toBe(200);
  expect(await status(addPicture(f.db, admin, id, png))).toBe(200);
  expect(await status(myPicture(f.db, p.owner, crypto.randomUUID()))).toBe(404);
  // No ids or addresses ride along in "Details we add".
  expect(await status(sendReport(f.db, admin, { ...input, clientKey: crypto.randomUUID(), details: { screen: "/workspaces/7b0c1f7e-1111-4222-8333-944455556666", version: "1", device: "Phone", browser: "Safari", time: new Date().toISOString() } }))).toBe(400);
  expect(await status(staffReport(f.db, p.member, id))).toBe(404);
  expect(await status(staffPublish(f.db, staff, { kind: "news", title: "Not mine to publish", published: true }))).toBe(404);
});

it("leaves no notice behind when the account is deleted", async () => {
  const { id } = await sendReport(f.db, p.viewer, { clientKey: crypto.randomUUID(), kind: "idea", topic: "events", text: "A printable list" });
  await withUser(f.db, staff, (tx) => tx.execute(sql`select help_staff_answer(${id}::uuid, 'Thank you', null)`));
  const notices = async () => (await f.admin.query("select count(*)::int as n from help_notices where user_id = $1", [p.viewer])).rows[0].n;
  expect(await notices()).toBeGreaterThan(0);
  await deleteMyAccount(f.db, p.viewer, new Date(), { confirm: "DELETE" }, null);
  expect(await notices()).toBe(0);
});
