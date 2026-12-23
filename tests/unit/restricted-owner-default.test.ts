import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Database tests migrate as a restricted, non-superuser owner by default (tests/database.ts), as staging and production do: a superuser owner
// bypasses row security and hid an ownerless-ministry race and invitations that could never be accepted. These files opt out, each for the reason
// given. Do not add to the list: seed through the application, or give the function under test its own restricted-owner test.
const links = "the fixture inserts or publishes response links directly, which the link guard reserves for the function owner";
const responses = "the fixture writes Connect responses directly, which the erasure guard reserves for the function owner";
const superuserFixtures: Record<string, string> = {
  "audit-unlinking.test.ts": responses,
  "campaigns.test.ts": "asserts that the campaign policies belong to current_user, meaning the role that ran the migrations",
  "community-joining-definer-owner.test.ts": "builds its own restricted owner by moving functions away from the superuser it migrated with",
  "connect-retention.test.ts": links,
  "crm-reports.test.ts": "the fixture inserts contact source events as superuser with no ministry context",
  "erasure.test.ts": responses,
  "hc-dec2-fixture.ts": links + " (callers that want the restricted owner seed through intake)",
  "hc-retention-db.test.ts": links,
  "hc02-connect.test.ts": links,
  "hc02-definer-owner.test.ts": "builds its own restricted owner; " + links,
  "hc02-upgrade.test.ts": links,
  "hc03-connect-links.test.ts": links + "; several assertions expect the guard's later errors",
  "hc03-definer-owner.test.ts": "builds its own restricted owner by moving functions away from the superuser it migrated with",
  "hc05-intake.test.ts": responses,
  "hc06b-foundation.test.ts": responses,
  "hc06c-source-filters.test.ts": responses,
  "role-statement-timeout.test.ts": "one half tests a migrating role that may alter the logins; the other half runs as the restricted owner",
};

it("opts out of the restricted migration owner only in the listed fixtures", () => {
  const found = readdirSync("tests/integration").filter((name) => /migrationOwner:\s*false/.test(readFileSync(`tests/integration/${name}`, "utf8")));
  expect(found.sort()).toEqual(Object.keys(superuserFixtures).sort());
  expect(readFileSync("tests/database.ts", "utf8")).toContain("(options.migrationOwner ?? true)");
});
