import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { demoOwnerEmail, demoSeedTarget } from "../../scripts/demo-ministry-gate";
import { demoPeople, demoTags, seedDemoOffice } from "../../scripts/demo-ministry-data";
import { FakeMailProvider } from "../../src/server/mail/fake-provider";
import { FakeCalendarProvider } from "../../src/server/calendar/fake-provider";

// The demo ministry seed (founder, 4 Dec 2026): test databases only, behind an explicit flag; synthetic people; fake office providers.
const url = "postgres://harvest_app:pw@127.0.0.1:5433/harvest_test_e2e";
const ok = { HARVEST_DEMO_SEED: "1", HARVEST_ENV: "test", NODE_ENV: "test", DATABASE_URL: url, HARVEST_DEMO_OWNER_EMAIL: "pr03-1@example.test" };

describe("demo seed gate", () => {
  it("accepts the local test database with the flag", () => {
    expect(demoSeedTarget(ok)).toEqual({ url, owner: "pr03-1@example.test", admin: null });
    expect(demoSeedTarget({ ...ok, HARVEST_DEMO_ADMIN_URL: "postgres://postgres:pw@localhost:5433/harvest_test_e2e" }).admin).toContain("localhost:5433");
  });
  it("refuses production in any form", () => {
    for (const key of ["NODE_ENV", "HARVEST_ENV", "VERCEL_ENV", "VERCEL_TARGET_ENV"]) expect(() => demoSeedTarget({ ...ok, [key]: "production" })).toThrow("DEMO_SEED_ENV_REFUSED");
  });
  it("needs the explicit flag", () => {
    expect(() => demoSeedTarget({ ...ok, HARVEST_DEMO_SEED: undefined })).toThrow("DEMO_SEED_FLAG_REQUIRED");
    expect(() => demoSeedTarget({ ...ok, HARVEST_DEMO_SEED: "true" })).toThrow("DEMO_SEED_FLAG_REQUIRED");
  });
  it("refuses preview and staging targets and non-test databases", () => {
    expect(() => demoSeedTarget({ ...ok, HARVEST_ENV: "preview" })).toThrow("DEMO_SEED_ENV_REFUSED");
    expect(() => demoSeedTarget({ ...ok, DATABASE_URL: "postgres://harvest_app:pw@db.example.com:5432/harvest_test" })).toThrow("QA_SEED_TARGET_REFUSED");
    expect(() => demoSeedTarget({ ...ok, DATABASE_URL: "postgres://harvest_app:pw@127.0.0.1:5433/harvest" })).toThrow("QA_SEED_TARGET_REFUSED");
    expect(() => demoSeedTarget({ ...ok, DATABASE_URL: "postgres://postgres:pw@127.0.0.1:5433/harvest_test" })).toThrow("QA_SEED_TARGET_REFUSED");
  });
  it("seeds only for a synthetic owner account", () => {
    expect(() => demoSeedTarget({ ...ok, HARVEST_DEMO_OWNER_EMAIL: "someone@gmail.com" })).toThrow("DEMO_SEED_OWNER_REFUSED");
    expect(() => demoSeedTarget({ ...ok, HARVEST_DEMO_OWNER_EMAIL: undefined })).toThrow("DEMO_SEED_OWNER_REFUSED");
    expect(demoOwnerEmail("a.b@example.invalid")).toBe(true);
  });
  it("keeps the admin connection on the same local database", () => {
    for (const admin of ["postgres://postgres:pw@db.example.com:5433/harvest_test_e2e", "postgres://postgres:pw@127.0.0.1:5433/harvest_test_other",
      "postgres://postgres:pw@127.0.0.1:5999/harvest_test_e2e", "not a url"]) {
      expect(() => demoSeedTarget({ ...ok, HARVEST_DEMO_ADMIN_URL: admin })).toThrow("DEMO_SEED_ADMIN_REFUSED");
    }
  });
});

describe("demo data", () => {
  it("has about forty synthetic people with Partner most used, then Volunteer", () => {
    expect(demoPeople).toHaveLength(40);
    expect(demoPeople.every((person) => person.email.endsWith("@example.invalid"))).toBe(true);
    expect(new Set(demoPeople.map((person) => person.email)).size).toBe(40);
    const count = (value: string) => demoPeople.filter((person) => person.tag === value).length;
    expect(count("partner")).toBeGreaterThan(count("volunteer"));
    expect(count("volunteer")).toBeGreaterThan(count("leader"));
    expect(demoTags.map((tag) => tag.label)).toEqual(["Partner", "Volunteer", "Leader"]);
    expect(demoPeople.filter((person) => person.starred).length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...demoPeople.map((person) => person.addedDaysAgo))).toBeLessThanOrEqual(60);
  });

  it("writes mail threads and calendar events only into the fake providers", async () => {
    const mail = new FakeMailProvider(), calendar = new FakeCalendarProvider(), credential = { secret: "fake-credential" };
    const now = new Date("2026-12-04T09:00:00Z");
    expect(await seedDemoOffice(mail, calendar, now)).toEqual({ mailThreads: 4, calendarEvents: 3 });
    expect((await mail.listThreads(credential, { accountRef: "account-1", folderRef: "inbox" })).items).toHaveLength(4);
    const events = (await calendar.listEvents(credential, { accountRef: "account-1" })).items;
    expect(events.map((event) => event.title)).toEqual(["Team prayer", "Leadership meeting", "Volunteer training"]);
    expect(events.flatMap((event) => event.attendees).every((email) => email.endsWith("@example.invalid"))).toBe(true);
    // Running again adds nothing to the calendar (same idempotency keys).
    await seedDemoOffice(mail, calendar, now);
    expect((await calendar.listEvents(credential, { accountRef: "account-1" })).items).toHaveLength(3);
  });
});
