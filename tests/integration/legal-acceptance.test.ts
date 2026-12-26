import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { users } from "../../src/db/schema";
import { legalDocuments } from "../../src/content/legal/documents";
import { legalPagesEnabled } from "../../src/lib/legal-mode";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { agreeToLegal, pendingLegal } from "../../src/server/legal";
import { exportMyData } from "../../src/server/your-data";
import { withUser } from "../../src/server/tenancy";
import { testDatabase } from "../database";

let f: Awaited<ReturnType<typeof testDatabase>>;
const ana = "legal-ana", ben = "legal-ben";
const all = ["terms", "privacy", "guidelines"];
const stored = async (user: string) => (await f.admin.query("select document, version, accepted_at from legal_acceptances where user_id=$1 order by document", [user])).rows;
const as = (user: string, query: ReturnType<typeof sql>) => withUser(f.db, user, async (tx) => (await tx.execute(query)).rows);

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([ana, ben].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
}, 120_000);
afterAll(async () => { await f?.close(); });

it("is off on the production and staging sites whatever the settings say, and elsewhere only when turned on", () => {
  expect(legalPagesEnabled({ HARVEST_LEGAL_PAGES: "enabled" })).toBe(true);
  expect(legalPagesEnabled({})).toBe(false);
  for (const site of [{ HARVEST_ENV: "production" }, { HARVEST_ENV: "staging" }, { VERCEL_ENV: "production" }]) expect(legalPagesEnabled({ ...site, HARVEST_LEGAL_PAGES: "enabled" })).toBe(false);
});

it("records each person's own agreement once, by the database's clock, and the app cannot change or remove it", async () => {
  expect(await pendingLegal(f.db, ana)).toEqual(all);
  await agreeToLegal(f.db, ana);
  await agreeToLegal(f.db, ana);
  expect(await pendingLegal(f.db, ana)).toEqual([]);
  expect(await pendingLegal(f.db, ben)).toEqual(all);
  expect((await stored(ana)).map((row) => [row.document, row.version])).toEqual([["guidelines", "1"], ["privacy", "1"], ["terms", "1"]]);
  // Nobody reads or writes another person's row, and no row can be altered, removed or dated by the app.
  expect(await as(ben, sql`select * from legal_acceptances`)).toEqual([]);
  await expect(as(ben, sql`insert into legal_acceptances (user_id, document, version) values (${ana}, 'terms', '9')`)).rejects.toThrow();
  await expect(as(ana, sql`update legal_acceptances set version = '9'`)).rejects.toThrow();
  await expect(as(ana, sql`delete from legal_acceptances`)).rejects.toThrow();
  await expect(as(ana, sql`insert into legal_acceptances (user_id, document, version, accepted_at) values (${ana}, 'terms', '9', '2000-01-01')`)).rejects.toThrow();
  // A new version asks again.
  const was = legalDocuments.terms.version;
  legalDocuments.terms.version = "2";
  try { expect(await pendingLegal(f.db, ana)).toEqual(["terms"]); } finally { legalDocuments.terms.version = was; }
});

it("is in the account download and goes when the account is deleted, leaving the other person's", async () => {
  await agreeToLegal(f.db, ben);
  const download = JSON.stringify(await exportMyData(f.db, null, ana));
  expect(download).toContain("legalAcceptances");
  const now = new Date();
  await deleteMyAccount(f.db, ana, now, { confirm: "DELETE" }, null, now);
  expect(await stored(ana)).toEqual([]);
  expect(await stored(ben)).toHaveLength(3);
});

it("records only the versions the person was shown, and refuses any other", async () => {
  await f.db.insert(users).values({ id: "legal-cara", name: "Cara", email: "legal-cara@example.invalid", emailVerified: true });
  const shown = [{ id: "terms" as const, version: "1" }, { id: "privacy" as const, version: "0" }];
  expect(await agreeToLegal(f.db, "legal-cara", shown)).toBe(false);
  expect(await agreeToLegal(f.db, "legal-cara", [])).toBe(false);
  expect(await stored("legal-cara")).toEqual([]);
  expect(await agreeToLegal(f.db, "legal-cara", [{ id: "privacy", version: "1" }])).toBe(true);
  expect((await stored("legal-cara")).map((row) => row.document)).toEqual(["privacy"]);
  expect(await pendingLegal(f.db, "legal-cara")).toEqual(["terms", "guidelines"]);
});

