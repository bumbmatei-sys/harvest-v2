import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { users } from "../../src/db/schema";
import { chargeNewItem, personalLimits, requireRoom } from "../../src/server/personal-limits";
import { writeNote } from "../../src/server/personal-notes";
import { writePrayer } from "../../src/server/personal-prayers";
import { writeReminder } from "../../src/server/personal-reminders";
import { withUser } from "../../src/server/tenancy";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));

let fixture: Awaited<ReturnType<typeof testDatabase>>;
const person = "limits-person";

beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true });
  await fixture.db.insert(users).values({ id: person, name: "Fixture", email: "limits@example.test", emailVerified: true });
});
afterAll(async () => { await fixture?.close(); });

it("refuses a new prayer or reminder when the person's room is full, and takes changes to the old ones", async () => {
  await fixture.admin.query("insert into personal_prayers (user_id, title) select $1, 'p' from generate_series(1, $2)", [person, personalLimits.prayers.total - 1]);
  const last = await writePrayer(fixture.db, person, { action: "create", title: "The last one" }) as { id: string; version: number };
  await expect(writePrayer(fixture.db, person, { action: "create", title: "One too many" })).rejects.toMatchObject({ status: 429 });
  await expect(writePrayer(fixture.db, person, { action: "save", id: last.id, version: last.version, title: "Changed", body: "" })).resolves.toMatchObject({ title: "Changed" });
  await fixture.admin.query("insert into personal_reminders (user_id, title, due_on) select $1, 'r', current_date from generate_series(1, $2)", [person, personalLimits.reminders.total]);
  await expect(writeReminder(fixture.db, person, { action: "create", title: "One too many", dueOn: "2027-01-01" })).rejects.toMatchObject({ status: 429 });
});

it("finds a note again when its create is repeated with no room left", async () => {
  const id = crypto.randomUUID();
  await writeNote(fixture.db, person, { action: "note", id, title: "Kept" });
  await fixture.admin.query("insert into personal_notes (user_id, title, body) select $1, 'n', '' from generate_series(1, $2)", [person, personalLimits.notes.total - 1]);
  await expect(writeNote(fixture.db, person, { action: "note", id, title: "Kept" })).resolves.toMatchObject({ id, title: "Kept" });
  await expect(writeNote(fixture.db, person, { action: "note", id: crypto.randomUUID(), title: "New" })).rejects.toMatchObject({ status: 429 });
});

it("ends a day's new items at the day's number, and keeps two together from taking one place", async () => {
  await chargeNewItem(fixture.db, "someone", "notes", 2);
  await chargeNewItem(fixture.db, "someone", "notes", 2);
  await expect(chargeNewItem(fixture.db, "someone", "notes", 2)).rejects.toMatchObject({ status: 429 });
  await fixture.admin.query("delete from personal_prayers");
  const add = () => withUser(fixture.db, person, async (tx) => {
    await requireRoom(tx, person, "prayers", 1);
    await tx.execute((await import("drizzle-orm")).sql`insert into personal_prayers (user_id, title) values (${person}, 'x')`);
  });
  const results = await Promise.allSettled([add(), add(), add()]);
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
});
