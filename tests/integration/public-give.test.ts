import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { emptyBioDefinition } from "../../src/lib/link-in-bio";
import { getBioPage, saveBioDraft, transitionBioPage } from "../../src/server/link-in-bio";
import { createFundraising, getFundraising, updateFundraising } from "../../src/server/fundraising";
import { saveGivePage } from "../../src/server/give-page";
import { createGivingMethod, listGivingMethods, updateGivingMethod } from "../../src/server/ways-to-give";
import { publicGiveData } from "../../src/server/public-give";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";
import { passSecondCheck } from "../staff-check";

// The public Give flow's data (migration 0251): published fundraising pages and enabled ways to give of a published link in bio page. Nothing else leaves.
vi.mock("server-only", () => ({}));
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
const db = () => fixture.db;
const handle = "give-flow-test";
async function fund(title: string, slug: string, showAmount: boolean, open: boolean) {
  const { id } = await createFundraising(db(), people.owner, people.tenant, { title, goalCents: "500000", currency: "EUR" }, randomUUID());
  await saveGivePage(db(), people.owner, people.tenant, id, { slug, description: `${title} description`, showAmount });
  if (open) { const row = await getFundraising(db(), people.owner, people.tenant, id); await updateFundraising(db(), people.owner, people.tenant, id, { version: row.version, action: "open" }); }
  return id;
}

beforeAll(async () => {
  noNetwork();
  fixture = await testDatabase({ migrationOwner: true });
  await passSecondCheck(fixture.admin);
  people = await seedPeople(fixture, "pubgive");
  const page = await getBioPage(db(), people.owner, people.tenant), file = randomUUID();
  const saved = await saveBioDraft(db(), people.owner, people.tenant, { version: page.version, handle, definition: { ...emptyBioDefinition("Open Fields Ministry"),
    blocks: [{ type: "giving", id: "give0001", hidden: false, tab: "partnership", title: "Ways to give" }] } });
  await fixture.admin.query("insert into bio_files(id,tenant_id,page_id,key,kind,name,mime,size,checksum,status) values($1,$2,$3,$4,'photo','p.png','image/png',10,$5,'ready')",
    [file, people.tenant, page.id, `workspaces/${people.tenant}/bio/${page.id}/files/${file}`, "c".repeat(64)]);
  const { withUser } = await import("../../src/server/tenancy");
  const set = await withUser(db(), people.owner, async (tx) => (await tx.execute(sql`select public.bio_photo_operate(${people.tenant}::uuid, 'set', ${file}::uuid, ${JSON.stringify({ version: saved.version, kind: "photo" })}::jsonb) as result`)).rows[0].result as { outcome: string });
  expect(set.outcome).toBe("ok");
  await createGivingMethod(db(), people.owner, people.tenant, { kind: "paypal", label: "PayPal", url: "https://paypal.me/openfields", enabled: true });
  await createGivingMethod(db(), people.owner, people.tenant, { kind: "zelle", label: "Zelle", handle: "give@example.org", enabled: false });
}, 240_000);
afterAll(async () => { vi.restoreAllMocks(); await fixture?.close(); });
const env = { HARVEST_STAGING_SCREENS: "1" } as Record<string, string | undefined>;

describe("public give data", () => {
  it("shows nothing before the page is published", async () => {
    expect(await publicGiveData(db(), handle, env)).toEqual({ funds: [], methods: [] });
  });

  it("lists published fundraising pages and enabled methods, with the currency only where the amount is shown", async () => {
    const fresh = await getBioPage(db(), people.owner, people.tenant);
    await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version: fresh.version });
    await fund("Local outreach", "local-outreach", true, true);
    await fund("Bibles", "bibles-fund", false, true);
    await fund("Draft fund", "draft-fund", true, false);
    const data = await publicGiveData(db(), handle, env);
    expect(data.funds.map((f) => f.title).sort()).toEqual(["Bibles", "Local outreach"]);
    expect(data.funds.find((f) => f.slug === "local-outreach")).toEqual({ slug: "local-outreach", title: "Local outreach", description: "Local outreach description", currency: "EUR" });
    expect(data.funds.find((f) => f.slug === "bibles-fund")?.currency).toBeNull();
    expect(data.methods.map((m) => m.kind)).toEqual(["paypal"]);
    expect(JSON.stringify(data)).not.toMatch(/goal|raised|500000|give@example/);
  });

  it("never lists another ministry's pages, and answers nothing for an unknown or malformed address", async () => {
    const { id } = await createFundraising(db(), people.outsider, people.other, { title: "Other fund", goalCents: "100", currency: "USD" }, randomUUID());
    await saveGivePage(db(), people.outsider, people.other, id, { slug: "other-fund", description: "x", showAmount: true });
    const row = await getFundraising(db(), people.outsider, people.other, id);
    await updateFundraising(db(), people.outsider, people.other, id, { version: row.version, action: "open" });
    expect((await publicGiveData(db(), handle, env)).funds.map((f) => f.slug)).not.toContain("other-fund");
    expect(await publicGiveData(db(), "no-such-handle", env)).toEqual({ funds: [], methods: [] });
    expect(await publicGiveData(db(), "Bad Handle!", env)).toEqual({ funds: [], methods: [] });
  });

  it("lists the switched-on ways with no Give block, or a hidden one, and none once they are all off", async () => {
    const off = { type: "link" as const, id: "link0001", hidden: false, tab: "home" as const, label: "Site", url: "https://example.org", icon: null };
    for (const blocks of [[off], [{ type: "giving" as const, id: "give0001", hidden: true, tab: "partnership" as const, title: "Ways to give" }, off]]) {
      const draft = await getBioPage(db(), people.owner, people.tenant);
      const saved = await saveBioDraft(db(), people.owner, people.tenant, { version: draft.version, definition: { ...emptyBioDefinition("Open Fields Ministry"), blocks } });
      await transitionBioPage(db(), people.owner, people.tenant, { action: "publish", version: saved.version });
      expect((await publicGiveData(db(), handle, env)).methods.map((m) => m.kind)).toEqual(["paypal"]);
      // The block's own read still keeps to the block.
      expect((await fixture.db.execute<{ r: unknown }>(sql`select public.bio_public_giving(${handle}) r`)).rows[0].r).toBeNull();
    }
    for (const method of await listGivingMethods(db(), people.owner, people.tenant)) if (method.enabled) {
      const { kind, label, url, handle: account, iban, bic, accountHolder, note, version } = method;
      await updateGivingMethod(db(), people.owner, people.tenant, method.id, { version, method: { kind, label, url, handle: account, iban, bic, accountHolder, note, enabled: false } });
      expect((await publicGiveData(db(), handle, env)).methods).toEqual([]);
      await updateGivingMethod(db(), people.owner, people.tenant, method.id, { version: version + 1, method: { kind, label, url, handle: account, iban, bic, accountHolder, note, enabled: true } });
    }
  });

  it("hides the pages when staff hide the ministry's giving details", async () => {
    await fixture.db.insert((await import("../../src/db/schema")).users).values({ id: "give-staff", name: "staff", email: "give-staff@example.test", emailVerified: true });
    await fixture.admin.query("select public.platform_staff_grant('give-staff', 'admin', 'ops@harvest')");
    const { withUser } = await import("../../src/server/tenancy");
    await withUser(db(), "give-staff", (tx) => tx.execute(sql`select public.platform_giving_standing(${people.tenant}::uuid, true, 'synthetic takedown')`));
    expect(await publicGiveData(db(), handle, env)).toEqual({ funds: [], methods: [] });
  });
});
