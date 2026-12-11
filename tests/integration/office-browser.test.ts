import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { ZodError } from "zod";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";
import { addBookmark, browserState, dismissBrowserNotice, removeBookmark, renameBookmark } from "../../src/server/office-browser";
import { AccessError } from "../../src/server/permissions";
import { withUser } from "../../src/server/tenancy";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>, people: Awaited<ReturnType<typeof seedPeople>>, spy: ReturnType<typeof noNetwork>;

beforeAll(async () => {
  spy = noNetwork();
  f = await testDatabase();
  people = await seedPeople(f, "ob", "example.invalid");
}, 90_000);
afterAll(async () => { try { expect(spy).not.toHaveBeenCalled(); } finally { spy?.mockRestore(); await f?.close(); } });

const neutral = async (promise: Promise<unknown>) => {
  const error = await promise.then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(AccessError);
  expect((error as AccessError).status).toBe(404);
};

describe("office browser bookmarks", () => {
  it("adds, lists, renames and removes the person's own bookmarks, normalizing the address", async () => {
    const first = await addBookmark(f.db, people.owner, people.tenant, { url: "example.org/hymns" });
    expect(first).toMatchObject({ url: "https://example.org/hymns", title: "example.org", position: 0 });
    const second = await addBookmark(f.db, people.owner, people.tenant, { url: "http://example.net/", title: "  Sermon notes  " });
    expect(second).toMatchObject({ url: "http://example.net/", title: "Sermon notes", position: 1 });
    expect((await browserState(f.db, people.owner, people.tenant)).bookmarks.map((b) => b.id)).toEqual([first.id, second.id]);
    expect(await renameBookmark(f.db, people.owner, people.tenant, first.id, { title: "Hymns" })).toMatchObject({ title: "Hymns", url: "https://example.org/hymns" });
    expect(await removeBookmark(f.db, people.owner, people.tenant, second.id)).toEqual({ removed: true });
    expect((await browserState(f.db, people.owner, people.tenant)).bookmarks.map((b) => b.title)).toEqual(["Hymns"]);
  });

  it("refuses anything but an http(s) address and titles over 120 characters", async () => {
    for (const url of ["javascript:alert(1)", "ftp://example.org", "data:text/html,hi", "hello", "https://user:pass@example.org", "", `https://example.org/${"a".repeat(2048)}`]) {
      await expect(addBookmark(f.db, people.owner, people.tenant, { url }), url).rejects.toBeInstanceOf(ZodError);
    }
    await expect(addBookmark(f.db, people.owner, people.tenant, { url: "example.org", title: "x".repeat(121) })).rejects.toBeInstanceOf(ZodError);
    await expect(addBookmark(f.db, people.owner, people.tenant, { url: "example.org", extra: 1 })).rejects.toBeInstanceOf(ZodError);
    const [{ id }] = (await browserState(f.db, people.owner, people.tenant)).bookmarks;
    await expect(renameBookmark(f.db, people.owner, people.tenant, id, { title: "   " })).rejects.toBeInstanceOf(ZodError);
  });

  it("shows each person only their own rows, and answers others' bookmarks with the neutral 404", async () => {
    const [mine] = (await browserState(f.db, people.owner, people.tenant)).bookmarks;
    expect((await browserState(f.db, people.admin, people.tenant)).bookmarks).toEqual([]);
    await neutral(renameBookmark(f.db, people.admin, people.tenant, mine.id, { title: "Taken" }));
    await neutral(removeBookmark(f.db, people.admin, people.tenant, mine.id));
    await neutral(removeBookmark(f.db, people.owner, people.tenant, "not-a-uuid"));
    // Row security: the app role with the admin's settings sees none of the owner's rows, and cannot write a row for someone else.
    const seen = await f.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${people.admin}, true), set_config('app.tenant_id', ${people.tenant}, true)`);
      return (await tx.execute(sql`select count(*)::int as n from public.office_bookmarks`)).rows[0];
    });
    expect(seen).toEqual({ n: 0 });
    await expect(f.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${people.admin}, true), set_config('app.tenant_id', ${people.tenant}, true)`);
      await tx.execute(sql`insert into public.office_bookmarks (tenant_id, user_id, title, url, position) values (${people.tenant}::uuid, ${people.owner}, 'x', 'https://example.org', 9)`);
    })).rejects.toMatchObject({ cause: { code: "42501" } });
  });

  it("answers members, viewers and other ministries with the same neutral 404", async () => {
    for (const actor of [people.member, people.viewer, people.outsider]) {
      await neutral(browserState(f.db, actor, people.tenant));
      await neutral(addBookmark(f.db, actor, people.tenant, { url: "example.org" }));
      await neutral(dismissBrowserNotice(f.db, actor, people.tenant));
    }
    await neutral(browserState(f.db, people.owner, people.other));
    await neutral(browserState(f.db, people.owner, "not-a-uuid"));
  });

  it("keeps at most 200 bookmarks per person, in the service and in the database", async () => {
    await f.admin.query("delete from office_bookmarks where tenant_id=$1 and user_id=$2", [people.tenant, people.admin]);
    await f.admin.query(`insert into office_bookmarks (tenant_id, user_id, title, url, position)
      select $1, $2, 'Site ' || n, 'https://example.org/' || n, n from generate_series(0, 198) n`, [people.tenant, people.admin]);
    expect(await addBookmark(f.db, people.admin, people.tenant, { url: "example.org/last" })).toMatchObject({ position: 199 });
    const error = await addBookmark(f.db, people.admin, people.tenant, { url: "example.org/over" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AccessError);
    expect((error as AccessError).status).toBe(409);
    await expect(f.admin.query("insert into office_bookmarks (tenant_id, user_id, title, url, position) values ($1,$2,'x','https://example.org',500)", [people.tenant, people.admin]))
      .rejects.toMatchObject({ code: "23514" });
    // Another person in the same ministry is unaffected.
    expect(await addBookmark(f.db, people.owner, people.tenant, { url: "example.org/second" })).toMatchObject({ url: "https://example.org/second" });
  });

  it("checks the address and title in the database too", async () => {
    for (const [title, url] of [["x", "javascript:alert(1)"], ["x", "ftp://example.org"], ["", "https://example.org"], ["x".repeat(121), "https://example.org"]]) {
      await expect(f.admin.query("insert into office_bookmarks (tenant_id, user_id, title, url, position) values ($1,$2,$3,$4,0)", [people.tenant, people.owner, title, url]), url)
        .rejects.toMatchObject({ code: "23514" });
    }
  });

  it("puts the person's own bookmarks and notice row in Download my data, and nobody else's", async () => {
    await dismissBrowserNotice(f.db, people.owner, people.tenant);
    const exportOf = async (actor: string) => (await withUser(f.db, actor, (tx) => tx.execute<{ v: { outcome: string; data: Record<string, Record<string, unknown>[]> } }>(sql`select public.account_export() as v`))).rows[0].v;
    const mine = await exportOf(people.owner);
    expect(mine.outcome).toBe("ok");
    const own = (await browserState(f.db, people.owner, people.tenant)).bookmarks;
    expect(own.length).toBeGreaterThan(0);
    expect(mine.data.officeBookmarks.map((row) => row.url)).toEqual(own.map((row) => row.url));
    expect(mine.data.officeBookmarks.every((row) => row.ministryId === people.tenant && !JSON.stringify(row).includes("example.org/199"))).toBe(true);
    expect(mine.data.officeBrowserSettings).toEqual([expect.objectContaining({ ministryId: people.tenant })]);
    // The admin's 200 bookmarks are theirs alone; the member has none.
    expect((await exportOf(people.admin)).data.officeBookmarks).toHaveLength(200);
    expect((await exportOf(people.admin)).data.officeBookmarks.some((row) => own.some((b) => b.url === row.url && row.title === b.title))).toBe(false);
    expect((await exportOf(people.member)).data.officeBookmarks).toEqual([]);
  });

  it("remembers the notice dismissal per person, and drops rows with the membership", async () => {
    expect((await browserState(f.db, people.owner, people.tenant)).noticeDismissed).toBe(true);
    expect(await dismissBrowserNotice(f.db, people.owner, people.tenant)).toEqual({ noticeDismissed: true });
    expect(await dismissBrowserNotice(f.db, people.owner, people.tenant)).toEqual({ noticeDismissed: true });
    expect((await browserState(f.db, people.owner, people.tenant)).noticeDismissed).toBe(true);
    expect((await browserState(f.db, people.admin, people.tenant)).noticeDismissed).toBe(false);
    await dismissBrowserNotice(f.db, people.admin, people.tenant);
    await f.admin.query("delete from workspace_members where tenant_id=$1 and user_id=$2", [people.tenant, people.admin]);
    const { rows } = await f.admin.query("select (select count(*) from office_bookmarks where user_id=$1)::int as b, (select count(*) from office_browser_settings where user_id=$1)::int as s", [people.admin]);
    expect(rows[0]).toEqual({ b: 0, s: 0 });
  });
});
