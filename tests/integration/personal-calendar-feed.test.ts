import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { personalPrayers, personalReminders, users } from "@/db/schema";
import { listPersonalCalendarFeed } from "@/server/personal-calendar-feed";
import { withUser } from "@/server/tenancy";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));

const a = "calendar-feed-a";
const b = "calendar-feed-b";
const from = "2028-02-28";
const middle = "2028-02-29";
const to = "2028-03-01";
const range = { from, to };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let fixture: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true });
  await fixture.db.insert(users).values([a, b].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  await withUser(fixture.db, a, async (tx) => {
    await tx.insert(personalReminders).values([
      { userId: a, id: id(1), dueOn: "2028-02-27", title: "Before range" },
      { userId: a, id: id(2), dueOn: from, title: "First day" },
      { userId: a, id: id(4), dueOn: middle, dueTime: "09:00", title: "Second at nine" },
      { userId: a, id: id(3), dueOn: middle, dueTime: "09:00", title: "First at nine" },
      { userId: a, id: id(5), dueOn: middle, dueTime: "08:00", title: "Eight o'clock" },
      { userId: a, id: id(6), dueOn: middle, title: "Untimed reminder" },
      { userId: a, id: id(7), dueOn: "2028-03-02", title: "After range" },
    ]);
    await tx.insert(personalPrayers).values([
      { userId: a, id: id(8), lastPrayedOn: "2028-02-27", title: "Before range" },
      { userId: a, id: id(9), lastPrayedOn: middle, title: "Prayed on leap day", body: "Synthetic private body" },
      { userId: a, id: id(10), lastPrayedOn: to, title: "Prayed on last day" },
      { userId: a, id: id(11), lastPrayedOn: "2028-03-02", title: "After range" },
      { userId: a, id: id(12), title: "Undated prayer" },
    ]);
  });
  await withUser(fixture.db, b, async (tx) => {
    await tx.insert(personalReminders).values({ userId: b, id: id(2), dueOn: from, title: "Other user's reminder" });
    await tx.insert(personalPrayers).values({ userId: b, id: id(9), lastPrayedOn: middle, title: "Other user's prayer" });
  });
}, 120_000);

afterAll(async () => { await fixture?.close(); });

it("normalizes and orders the user's dated items across both inclusive boundaries", async () => {
  const reminder = (n: number, date: string, time: string | null, title: string) => ({
    id: id(n), kind: "reminder", date, time, title, href: "/account/calendar",
  });
  const prayer = (n: number, date: string, title: string) => ({
    id: id(n), kind: "prayer", date, time: null, title, href: "/account/communities",
  });

  await expect(listPersonalCalendarFeed(fixture.db, a, range)).resolves.toEqual([
    reminder(2, from, null, "First day"),
    reminder(5, middle, "08:00", "Eight o'clock"),
    reminder(3, middle, "09:00", "First at nine"),
    reminder(4, middle, "09:00", "Second at nine"),
    prayer(9, middle, "Prayed on leap day"),
    reminder(6, middle, null, "Untimed reminder"),
    prayer(10, to, "Prayed on last day"),
  ]);
});

it("isolates each user's rows even when their item IDs overlap", async () => {
  await expect(listPersonalCalendarFeed(fixture.db, b, range)).resolves.toMatchObject([
    { id: id(2), title: "Other user's reminder" },
    { id: id(9), title: "Other user's prayer" },
  ]);
  await withUser(fixture.db, b, async (tx) => {
    expect(await tx.select({ userId: personalReminders.userId }).from(personalReminders)).toEqual([{ userId: b }]);
    expect(await tx.select({ userId: personalPrayers.userId }).from(personalPrayers)).toEqual([{ userId: b }]);
  });
});

it.each([
  { ...range, from: "2028-2-28" },
  { ...range, to: "2028-02-30" },
  { ...range, from: "2027-02-29" },
  { ...range, from: "0000-02-28" },
  { from: "0000-01-01", to: "0000-01-02" },
  { from: to, to: from },
  { from: "2028-01-01", to: "2028-04-11" },
  { ...range, limit: 0 },
  { ...range, limit: 201 },
  { ...range, limit: 1.5 },
  { ...range, limit: "1" },
  { ...range, userId: b },
])("rejects invalid input %j with a Zod error", async (input) => {
  await expect(listPersonalCalendarFeed(fixture.db, a, input)).rejects.toBeInstanceOf(ZodError);
});

it("accepts a 100-day span and returns an empty result when there are no matches", async () => {
  await expect(listPersonalCalendarFeed(fixture.db, a, { from: "2029-01-01", to: "2029-04-11" })).resolves.toEqual([]);
});

it("applies the requested and default limits after combining and sorting the sources", async () => {
  const date = "2028-05-01";
  await withUser(fixture.db, a, async (tx) => {
    await tx.insert(personalReminders).values(Array.from({ length: 200 }, (_, index) => ({
      userId: a, id: id(100 + index), dueOn: date, title: "Untimed reminder",
    })));
    await tx.insert(personalPrayers).values({ userId: a, id: id(13), lastPrayedOn: date, title: "Prayed that day" });
  });
  const input = { from: date, to: date };
  const items = await listPersonalCalendarFeed(fixture.db, a, input);
  expect(items.map((item) => item.id)).toEqual([id(13), ...Array.from({ length: 199 }, (_, index) => id(100 + index))]);
  await expect(listPersonalCalendarFeed(fixture.db, a, { ...input, limit: 2 })).resolves.toEqual(items.slice(0, 2));
  await expect(listPersonalCalendarFeed(fixture.db, a, { ...input, limit: 200 })).resolves.toEqual(items);
});
