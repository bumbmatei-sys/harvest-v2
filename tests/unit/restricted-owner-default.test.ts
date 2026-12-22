import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Database tests migrate as a restricted, non-superuser owner by default (tests/database.ts), as staging and production do: a superuser owner
// bypasses row security and hid an ownerless-ministry race and invitations that could never be accepted. These files opt out because their
// fixtures write rows a guard trigger reserves for the function owner. Do not add to the list: seed through the application, or give the
// function under test its own restricted-owner test.
const superuserFixtures = [
  "audit-unlinking.test.ts", "campaigns.test.ts", "community-joining-definer-owner.test.ts", "connect-retention.test.ts", "crm-reports.test.ts",
  "erasure.test.ts", "hc-dec2-fixture.ts", "hc-retention-db.test.ts", "hc02-connect.test.ts", "hc02-definer-owner.test.ts", "hc02-upgrade.test.ts",
  "hc03-connect-links.test.ts", "hc03-definer-owner.test.ts", "hc05-intake.test.ts", "hc06b-foundation.test.ts", "hc06c-source-filters.test.ts",
  "role-statement-timeout.test.ts",
];

it("opts out of the restricted migration owner only in the listed fixtures", () => {
  const found = readdirSync("tests/integration").filter((name) => /migrationOwner:\s*false/.test(readFileSync(`tests/integration/${name}`, "utf8")));
  expect(found.sort()).toEqual([...superuserFixtures].sort());
  expect(readFileSync("tests/database.ts", "utf8")).toContain("(options.migrationOwner ?? true)");
});
