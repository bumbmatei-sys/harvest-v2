import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { listReminders, writeReminder } from "@/server/personal-reminders";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
const a = "reminder-a", b = "reminder-b", range = { from: "2026-03-01", to: "2026-03-31" };
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  for (const user of [a, b]) await f.admin.query("insert into users(id,name,email) values ($1,$1,$2)", [user, user + "@example.invalid"]);
}, 120_000);
afterAll(async () => { await f?.close(); });

it("saves only the owner's current version: title, day and time change, the version goes up and done stays", async () => {
  const made = await writeReminder(f.db, a, { action: "create", title: "Synthetic call", dueOn: "2026-03-02", dueTime: "09:00" }) as { id: string; version: number };
  const done = await writeReminder(f.db, a, { action: "done", id: made.id, version: made.version, done: true }) as unknown as { version: number };
  const change = { action: "save", id: made.id, version: done.version, title: "Synthetic visit", dueOn: "2026-03-05", dueTime: null };

  // Another account cannot save it; nothing changes.
  await expect(writeReminder(f.db, b, change)).rejects.toMatchObject({ status: 409 });
  expect(await listReminders(f.db, a, range)).toMatchObject([{ title: "Synthetic call", dueOn: "2026-03-02", version: done.version }]);
  // An old version is refused.
  await expect(writeReminder(f.db, a, { ...change, version: made.version })).rejects.toMatchObject({ status: 409 });

  await writeReminder(f.db, a, change);
  const [saved] = await listReminders(f.db, a, range);
  expect(saved).toMatchObject({ title: "Synthetic visit", dueOn: "2026-03-05", dueTime: null, version: done.version + 1 });
  expect(saved.doneAt).not.toBeNull();
});
