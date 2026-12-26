import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { users } from "@/db/schema";
import { setChurchDirectoryOptIn } from "@/server/church-directory";
import { saveMinistryProfile } from "@/server/ministry-profile";
import { setChurchFollow } from "@/server/personal-churches";
import { getPersonalHomeCounts } from "@/server/personal-home-counts";
import { writeNote } from "@/server/personal-notes";
import { addPersonalPin } from "@/server/personal-pins";
import { writePrayer } from "@/server/personal-prayers";
import { writeReminder } from "@/server/personal-reminders";
import { staffVerifyChurch } from "@/server/platform/church-directory";
import { withUser } from "@/server/tenancy";
import { createWorkspace } from "@/server/workspaces";
import { testDatabase } from "../database";
import { passSecondCheck } from "../staff-check";

vi.mock("server-only", () => ({}));

const a = "counts-a", b = "counts-b";
const now = new Date("2026-01-15T12:00:00Z");
let fixture: Awaited<ReturnType<typeof testDatabase>>;

beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true });
  await passSecondCheck(fixture.admin);
  const { db, admin } = fixture;
  const staff = "counts-staff";
  await db.insert(users).values([a, b, staff].map(id => ({ id, name: id, email: `${id}@example.invalid` })));

  const note = await writeNote(db, a, { action: "note", title: "Synthetic note", body: "Synthetic note body" });
  await addPersonalPin(db, a, { itemType: "note", itemId: note.id });
  await writeNote(db, a, { action: "note", title: "Synthetic unpinned note" });
  const deletedNote = await writeNote(db, a, { action: "note", title: "Synthetic deleted note" });
  await addPersonalPin(db, a, { itemType: "note", itemId: deletedNote.id });
  await writeNote(db, a, { action: "delete", id: deletedNote.id, version: 1 });

  await writePrayer(db, a, { action: "create", title: "Synthetic open prayer", body: "Synthetic prayer body" });
  const answered = await writePrayer(db, a, { action: "create", title: "Synthetic answered prayer" });
  await writePrayer(db, a, { action: "answered", id: answered.id, version: 1, answered: true });

  await writeReminder(db, a, { action: "create", title: "Synthetic overdue reminder", dueOn: "2026-01-14" });
  await writeReminder(db, a, { action: "create", title: "Synthetic reminder today", dueOn: "2026-01-15", dueTime: "08:00" });
  await writeReminder(db, a, { action: "create", title: "Synthetic future reminder", dueOn: "2026-01-16" });
  const done = await writeReminder(db, a, { action: "create", title: "Synthetic completed reminder", dueOn: "2026-01-16" });
  await writeReminder(db, a, { action: "done", id: done.id, version: 1, done: true });

  const { tenantId } = await createWorkspace(db, a, "Synthetic church", "church");
  await admin.query("select public.platform_staff_grant($1, 'admin', 'ops@example.invalid')", [staff]);
  await saveMinistryProfile(db, a, tenantId, {
    version: 0,
    published: true,
    fields: { name: { value: "Synthetic church", visibility: "public" } },
    locations: [{
      name: "Synthetic location", address1: "1 Example Road", city: "Example City",
      region: "Example Region", country: "GB", primary: true, visibility: "public",
    }],
  });
  await setChurchDirectoryOptIn(db, a, tenantId, { optedIn: true });
  await staffVerifyChurch(db, staff, tenantId, { verified: true });
  await setChurchFollow(db, a, { tenantId, follow: true });
}, 120_000);

afterAll(async () => { await fixture?.close(); });

it("returns only the five integer counts and excludes deleted, answered, overdue and completed items", async () => {
  await expect(getPersonalHomeCounts(fixture.db, a, { now })).resolves.toStrictEqual({
    pinsCount: 1,
    notesCount: 2,
    activePrayersCount: 1,
    upcomingRemindersCount: 2,
    followedChurchesCount: 1,
  });
});

it("drops yesterday's reminders at the UTC date boundary", async () => {
  const before = await getPersonalHomeCounts(fixture.db, a, { now: new Date("2026-01-15T23:59:59.999Z") });
  const after = await getPersonalHomeCounts(fixture.db, a, { now: new Date("2026-01-16T00:00:00.000Z") });
  expect(before.upcomingRemindersCount).toBe(2);
  expect(after.upcomingRemindersCount).toBe(1);
});

it("returns zeros for another user and enforces RLS even without application filters", async () => {
  await expect(getPersonalHomeCounts(fixture.db, b, { now })).resolves.toStrictEqual({
    pinsCount: 0,
    notesCount: 0,
    activePrayersCount: 0,
    upcomingRemindersCount: 0,
    followedChurchesCount: 0,
  });

  await withUser(fixture.db, b, async (tx) => {
    const { rows } = await tx.execute(sql`
      select
        (select count(*)::int from personal_pins) as pins,
        (select count(*)::int from personal_notes) as notes,
        (select count(*)::int from personal_prayers) as prayers,
        (select count(*)::int from personal_reminders) as reminders,
        (select count(*)::int from church_follows) as follows
    `);
    expect(rows).toStrictEqual([{ pins: 0, notes: 0, prayers: 0, reminders: 0, follows: 0 }]);
  });
});

it("rejects empty, blank and non-string user IDs before consulting the database", async () => {
  const db = { transaction: vi.fn() };
  for (const userId of ["", "  ", 42, null, undefined]) {
    await expect(getPersonalHomeCounts(db as unknown as typeof fixture.db, userId as string, { now }))
      .rejects.toThrow(TypeError);
  }
  expect(db.transaction).not.toHaveBeenCalled();
});
