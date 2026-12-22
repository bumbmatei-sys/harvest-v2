import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { withUser } from "@/server/tenancy";
import { listBibleSaved, removeBibleSaved, saveBibleItem, uploadBibleSaved } from "@/server/personal-bible";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
const a = "bible-a", b = "bible-b";
const range = { book: "JHN", chapter: 1, verse: 1 };
const status = (promise: Promise<unknown>) => promise.then(() => 200, (e: { status?: number; name?: string }) => e.status ?? (e.name === "ZodError" ? 400 : 500));
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  for (const user of [a, b]) await f.admin.query("insert into users(id,name,email) values ($1,$1,$2)", [user, user + "@example.invalid"]);
}, 120_000);
afterAll(async () => { await f?.close(); });

it("keeps one bookmark and one highlight per passage, and edits a reflection in place", async () => {
  const bookmark = await saveBibleItem(f.db, a, { kind: "bookmark", version: "KJV", range });
  expect(bookmark).toEqual({ id: expect.any(String), kind: "bookmark", version: "KJV", range, createdAt: expect.any(String) });
  const again = await Promise.all([0, 1, 2].map(() => saveBibleItem(f.db, a, { kind: "bookmark", version: "KJV", range })));
  expect(new Set(again.map((item) => item.id))).toEqual(new Set([bookmark.id]));
  await saveBibleItem(f.db, a, { kind: "highlight", version: "KJV", range, color: "sage" });
  const rose = await saveBibleItem(f.db, a, { kind: "highlight", version: "KJV", range, color: "rose" });
  const note = await saveBibleItem(f.db, a, { kind: "reflection", version: "KJV", range: { book: "PSA", chapter: 23, verse: 1, endVerse: 2 }, text: "Synthetic thought" });
  const edited = await saveBibleItem(f.db, a, { kind: "reflection", version: "KJV", range: { book: "PSA", chapter: 23, verse: 1, endVerse: 2 }, text: "Edited thought", id: note.id });
  expect(edited).toMatchObject({ id: note.id, text: "Edited thought", createdAt: (note as { createdAt: string }).createdAt, updatedAt: expect.any(String) });
  const all = await listBibleSaved(f.db, a);
  expect(all.map((item) => item.kind).sort()).toEqual(["bookmark", "highlight", "reflection"]);
  expect(all.find((item) => item.kind === "highlight")).toMatchObject({ id: rose.id, color: "rose", range });
  expect(all.find((item) => item.kind === "reflection")!.range).toEqual({ book: "PSA", chapter: 23, verse: 1, endVerse: 2 });
  expect((await listBibleSaved(f.db, a, { version: "KJV", book: "JHN", chapter: "1" })).map((item) => item.kind).sort()).toEqual(["bookmark", "highlight"]);
});

it("is readable, changeable and removable by its owner only, even without application filters", async () => {
  const [mine] = await listBibleSaved(f.db, a);
  expect(await listBibleSaved(f.db, b)).toEqual([]);
  expect(await status(saveBibleItem(f.db, b, { kind: "reflection", version: "KJV", range, text: "Intrusion", id: mine.id }))).toBe(200);
  await removeBibleSaved(f.db, b, { id: mine.id });
  await withUser(f.db, b, async (tx) => {
    expect((await tx.execute(sql`select * from personal_bible_saved where user_id <> ${b}`)).rows).toEqual([]);
    expect((await tx.execute(sql`delete from personal_bible_saved where user_id <> ${b} returning id`)).rows).toEqual([]);
    expect((await tx.execute(sql`update personal_bible_saved set body = 'x' where user_id <> ${b} returning id`)).rows).toEqual([]);
  });
  await expect(withUser(f.db, b, (tx) => tx.execute(sql`insert into personal_bible_saved(user_id,kind,version,book,chapter,verse,end_verse) values (${a},'bookmark','KJV','JHN',2,1,1)`)))
    .rejects.toMatchObject({ cause: { code: "42501" } });
  expect((await listBibleSaved(f.db, a)).length).toBe(3);
});

it("uploads what a device kept once, without doubling what is already there or trusting its ids", async () => {
  const stored = [
    { id: "device-1", kind: "bookmark", version: "KJV", range, createdAt: "2026-12-01T10:00:00.000Z" },
    { id: randomUUID(), kind: "highlight", version: "KJV", range: { book: "GEN", chapter: 1, verse: 1 }, color: "blue", createdAt: "2026-12-02T10:00:00.000Z" },
    { id: "device-3", kind: "reflection", version: "KJV", range: { book: "GEN", chapter: 1, verse: 2 }, text: "From the device", createdAt: "2026-12-03T10:00:00.000Z", updatedAt: "2026-12-04T10:00:00.000Z" },
  ];
  await uploadBibleSaved(f.db, b, { items: stored });
  await uploadBibleSaved(f.db, b, { items: stored });
  const mine = await listBibleSaved(f.db, b);
  expect(mine.filter((item) => item.version === "KJV" && item.range.book === "GEN").map((item) => item.kind).sort()).toEqual(["highlight", "reflection"]);
  expect(mine.filter((item) => item.kind === "reflection" && item.text === "From the device")).toHaveLength(1);
  expect(mine.find((item) => item.kind === "highlight")!.createdAt).toBe("2026-12-02T10:00:00.000Z");
});

it("refuses anything that is not a passage", async () => {
  for (const bad of [
    { kind: "bookmark", version: "KJV", range: { book: "XYZ", chapter: 1, verse: 1 } }, { kind: "bookmark", version: "KJV", range: { book: "JHN", chapter: 22, verse: 1 } },
    { kind: "bookmark", version: "KJV", range: { book: "JHN", chapter: 1, verse: 3, endVerse: 2 } }, { kind: "highlight", version: "KJV", range, color: "neon" },
    { kind: "reflection", version: "KJV", range, text: "" }, { kind: "reflection", version: "KJV", range, text: "x".repeat(5001) },
    { kind: "bookmark", version: "<x>", range }, { kind: "bookmark", version: "KJV", range, userId: b },
  ]) expect(await status(saveBibleItem(f.db, a, bad)), JSON.stringify(bad).slice(0, 80)).toBe(400);
});

it("is in the data export and goes with the account", async () => {
  const exported = await withUser(f.db, a, async (tx) => (await tx.execute<{ v: unknown }>(sql`select public.account_export() as v`)).rows[0].v);
  expect(JSON.stringify(exported)).toContain("Edited thought");
  await withUser(f.db, a, (tx) => tx.execute(sql`select public.account_delete('DELETE')`));
  expect((await f.admin.query("select 1 from personal_bible_saved where user_id=$1", [a])).rows).toEqual([]);
  expect((await f.admin.query("select 1 from personal_bible_saved where user_id=$1", [b])).rows.length).toBeGreaterThan(0);
});

it("saves the good items around a refused one and says which were refused", async () => {
  const user = "bible-c";
  await f.admin.query("insert into users(id,name,email) values ($1,$1,$2)", [user, user + "@example.invalid"]);
  const at = "2026-12-01T10:00:00.000Z", good = (id: string, verse: number) => ({ id, kind: "bookmark", version: "KJV", range: { ...range, verse }, createdAt: at });
  const result = await uploadBibleSaved(f.db, user, { items: [good("one", 1), { ...good("bad", 2), range: { book: "XYZ", chapter: 1, verse: 1 } }, good("three", 3)] });
  expect(result).toEqual({ uploaded: 2, refused: ["bad"] });
  // A refused id comes back whole, or the device could not match it and would send it for ever.
  const long = "x".repeat(150);
  expect(await uploadBibleSaved(f.db, user, { items: [good(long, 4)] })).toEqual({ uploaded: 0, refused: [long] });
  expect((await listBibleSaved(f.db, user)).map((item) => item.range.verse).sort()).toEqual([1, 3]);
  for (const bad of [{}, { items: "x" }, { items: [], userId: a }, { items: Array(501).fill(good("many", 1)) }]) expect(await status(uploadBibleSaved(f.db, user, bad))).toBe(400);
});

