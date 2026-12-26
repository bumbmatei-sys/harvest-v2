import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createContact, getContact, listContacts } from "../../src/server/contacts";
import { searchFold } from "../../src/lib/search-fold";

let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;
const owner = "s-owner";
const names = ["Ștefan Țăranu", "Đặng Thị Huệ", "Ana Núñez", "Łukasz Øster", "أحمد", "שָׂרָה", "王小明"];
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values({ id: owner, name: owner, email: `${owner}@example.test`, emailVerified: true });
  tenant = (await createWorkspace(f.db, owner, "Search", "church")).tenantId;
}, 120_000);
afterAll(async () => { await f?.close(); });

it("folds the same way in the database and in the browser", async () => {
  for (const name of [...names, "İstanbul", "Zoë ÅNGSTRÖM", "Đỗ", "ελληνικά ΆΈ"]) {
    const { rows: [row] } = await f.admin.query("select public.search_fold($1) as folded", [name]);
    expect([name, row.folded]).toEqual([name, searchFold(name)]);
  }
});

it("finds people without their accents, and says who is already here", async () => {
  for (const name of names) await createContact(f.db, owner, tenant, { name });
  const found = async (q: string) => (await listContacts(f.db, owner, tenant, { q })).rows.map((row) => row.name);
  for (const [typed, name] of [["stefan taranu", "Ștefan Țăranu"], ["DANG", "Đặng Thị Huệ"], ["nunez", "Ana Núñez"], ["lukasz oster", "Łukasz Øster"], ["احمد", "أحمد"], ["שרה", "שָׂרָה"], ["Ștefan", "Ștefan Țăranu"], ["小", "王小明"]]) {
    expect([typed, await found(typed)]).toEqual([typed, [name]]);
  }
  const twin = await createContact(f.db, owner, tenant, { name: "Stefan  Taranu" });
  expect((await getContact(f.db, owner, tenant, twin.id)).possibleDuplicates.map((person) => person.name)).toEqual(["Ștefan Țăranu"]);
});

it("stays quick with 5,000 people", async () => {
  await f.admin.query("insert into contacts (tenant_id, name) select $1, 'Persoană Număr ' || n from generate_series(1, 5000) n", [tenant]);
  await f.admin.query("analyze contacts");
  const search = () => listContacts(f.db, owner, tenant, { q: "persoana numar 4999" });
  await search();
  const at = performance.now();
  const page = await search();
  const took = performance.now() - at;
  process.stdout.write(`SEARCH 5000 ${took.toFixed(0)} ms\n`);
  expect(page.rows.map((row) => row.name)).toEqual(["Persoană Număr 4999"]);
  // Measured about 0.1 s here; the bound is loose so a busy machine does not fail it.
  expect(took).toBeLessThan(1_500);
});
