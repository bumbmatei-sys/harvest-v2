import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { testDatabase } from "../database";
import { withUser } from "@/server/tenancy";
import { addPersonalPin, listPersonalPins, removePersonalPin } from "@/server/personal-pins";
import { writeNote } from "@/server/personal-notes";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
const a = "pin-a", b = "pin-b";
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  for (const user of [a, b]) await f.admin.query("insert into users(id,name,email) values ($1,$1,$2)", [user, user + "@example.invalid"]);
}, 120_000);
afterAll(async () => { await f?.close(); });

it("keeps one pin on concurrent retries and isolates reads and deletes even without application filters", async () => {
  const note = await writeNote(f.db, a, { action: "note", title: "Synthetic journal" });
  const input = { itemType: "note", itemId: note.id };
  await Promise.all([addPersonalPin(f.db, a, input), addPersonalPin(f.db, a, input)]);
  const pins = await listPersonalPins(f.db, a);
  expect(pins).toMatchObject([{ ...input, title: "Synthetic journal" }]);
  await expect(addPersonalPin(f.db, b, input)).rejects.toMatchObject({ status: 404 });
  expect(await listPersonalPins(f.db, b)).toEqual([]);
  await removePersonalPin(f.db, b, input);
  await withUser(f.db, b, async tx => {
    expect((await tx.execute(sql`select * from personal_pins`)).rows).toEqual([]);
    expect((await tx.execute(sql`delete from personal_pins returning id`)).rows).toEqual([]);
  });
  expect(await listPersonalPins(f.db, a)).toEqual(pins);
  await removePersonalPin(f.db, a, input);
  expect(await listPersonalPins(f.db, a)).toEqual([]);
});

it("uses the current source title and drops the pin when its source is deleted", async () => {
  const note = await writeNote(f.db, a, { action: "note", title: "Synthetic title" });
  await addPersonalPin(f.db, a, { itemType: "note", itemId: note.id });
  await writeNote(f.db, a, { action: "save", id: note.id, version: 1, title: "Edited" });
  expect(await listPersonalPins(f.db, a)).toMatchObject([{ title: "Edited" }]);
  await writeNote(f.db, a, { action: "delete", id: note.id, version: 2 });
  expect(await listPersonalPins(f.db, a)).toEqual([]);
});

it("rejects unknown types, malformed ids and client-supplied ownership", () => {
  for (const write of [addPersonalPin, removePersonalPin]) {
    expect(() => write(f.db, a, { itemType: "contact", itemId: randomUUID() })).toThrow(ZodError);
    expect(() => write(f.db, a, { itemType: "note", itemId: "invalid" })).toThrow(ZodError);
    expect(() => write(f.db, a, { itemType: "note", itemId: randomUUID(), userId: b })).toThrow(ZodError);
  }
});
