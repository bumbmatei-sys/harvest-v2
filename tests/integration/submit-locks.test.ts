import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCampaign } from "../../src/server/campaigns";
import { createConnectLink, transitionConnectLink } from "../../src/server/connect-links";
import { publishIntakeForm, readIntakeManifest, submitIntake } from "../../src/server/connect-intake";

vi.mock("server-only", () => ({}));
// U01-01 lock audit: under FORCE row security a FOR SHARE that no UPDATE policy covers silently locks nothing, so a public submit could pass an
// unpublish or archive that is committing. Holding each row proves the submit waits for it. Restricted migration owner, synthetic data only.
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, campaign: string, link: { id: string; publicCode: string }, version: string;
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  vi.stubEnv("NODE_ENV", "test"); vi.stubEnv("DATABASE_URL", f.appURL);
  vi.stubEnv("HARVEST_CONNECT_INTAKE", "synthetic"); vi.stubEnv("HARVEST_CONNECT_TEST_KEY", "a".repeat(64));
  await f.db.insert(users).values({ id: "lock-owner", name: "Owner", email: "lock-owner@example.test", emailVerified: true });
  tenant = (await createWorkspace(f.db, "lock-owner", "Lock Probe")).tenantId;
  campaign = (await createCampaign(f.db, "lock-owner", tenant, { name: "Campaign", type: "conference" }, randomUUID())).id;
  version = (await publishIntakeForm(f.db, "lock-owner", tenant, campaign, { name: "V3", notice: "Synthetic test", retentionDays: 1,
    purposes: ["account_communications", "newsletter"],
    definition: { kind: "connect-intake-v3", syntheticOnly: true, preferredName: false, followUpChannel: "email" } })).id;
  link = await createConnectLink(f.db, "lock-owner", tenant, campaign, { formVersionId: version });
  await transitionConnectLink(f.db, "lock-owner", tenant, campaign, link.id, { action: "publish" });
}, 120_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

it.each([
  ["campaigns", () => campaign], ["campaign_response_links", () => link.id], ["form_versions", () => version],
])("a public intake submit waits for a lock held on its %s row", async (table, id) => {
  const manifest = (await readIntakeManifest(f.db, "qr", link.publicCode))!;
  await f.admin.query("begin");
  let waiting: Promise<unknown>;
  try {
    await f.admin.query(`select 1 from ${table} where id = $1 for update`, [id()]);
    waiting = submitIntake(f.db, "qr", link.publicCode, { submissionId: randomUUID(), receiptToken: manifest.receiptToken, stamp: manifest.stamp,
      capability: manifest.capability, purposes: ["account_communications"], email: `${randomUUID().slice(0, 8)}@example.test`, phone: "",
      preferredName: "", website: "" });
    const early = await Promise.race([waiting.then(() => "finished", () => "failed"), new Promise<string>((resolve) => setTimeout(() => resolve("waiting"), 1_500))]);
    expect(early).toBe("waiting");
  } finally { await f.admin.query("commit"); }
  await expect(waiting).resolves.toMatchObject({ pending: true });
});
