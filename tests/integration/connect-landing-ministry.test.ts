// A QR or short link's page names its ministry (arriving-new, must 3). Runs under a restricted migration owner, as production does. Synthetic data only.
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCampaign } from "../../src/server/campaigns";
import { createConnectLink, transitionConnectLink } from "../../src/server/connect-links";
import { resolveLandingMinistry } from "../../src/server/connect-landing";
import { setMinistryStanding } from "../../src/server/discover/platform";
import { withTenant } from "../../src/server/tenancy";

vi.mock("server-only", () => ({}));

let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, campaign: string;
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(["m-owner", "m-platform"].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "m-owner", "Grace Hill Church", "church")).tenantId;
  campaign = (await createCampaign(f.db, "m-owner", tenant, { name: "Synthetic outreach", type: "conference" }, "landing-ministry")).id;
}, 240_000);
afterAll(async () => { await f?.close(); });

it("names the ministry of a live code only, and nothing for a disabled link or a suspended or closing ministry", async () => {
  const link = await createConnectLink(f.db, "m-owner", tenant, campaign, {});
  const found = () => resolveLandingMinistry(f.db, "qr", link.publicCode);
  expect(await found()).toBeUndefined();
  await transitionConnectLink(f.db, "m-owner", tenant, campaign, link.id, { action: "publish" });
  expect(await found()).toEqual({ name: "Grace Hill Church", handle: null });
  expect(await resolveLandingMinistry(f.db, "short", link.shortCode)).toEqual({ name: "Grace Hill Church", handle: null });
  expect(await resolveLandingMinistry(f.db, "qr", "f".repeat(32))).toBeUndefined();

  await setMinistryStanding(f.workerPool, tenant, true, "m-platform", "Synthetic check");
  expect(await found()).toBeUndefined();
  await setMinistryStanding(f.workerPool, tenant, false, "m-platform");

  const close = (on: boolean) => withTenant(f.db, "m-owner", tenant, "workspace:read", async (tx) => (await tx.execute<{ v: string }>(sql`select public.ministry_set_closing(${tenant}::uuid, 'Grace Hill Church', ${on}) as v`)).rows[0]!.v, { allowClosing: true });
  expect(await close(true)).toBe("done");
  expect(await found()).toBeUndefined();
  expect(await close(false)).toBe("done");
  expect(await found()).toEqual({ name: "Grace Hill Church", handle: null });

  await transitionConnectLink(f.db, "m-owner", tenant, campaign, link.id, { action: "disable" });
  expect(await found()).toBeUndefined();
  // Every setting the function used is cleared, and only the app may run it.
  const settings = await f.db.transaction(async (tx) => {
    await tx.execute(sql`select public.resolve_connect_landing_ministry('qr', ${link.publicCode})`);
    return (await tx.execute<{ v: string | null }>(sql`select string_agg(coalesce(current_setting(n, true), ''), '') as v from unnest(array['app.connect_resolve_code','app.connect_resolve_tenant','app.connect_landing_link','app.connect_ministry_tenant','app.discover_read','app.bio_tenant']) n`)).rows[0]!.v;
  });
  expect(settings ?? "").toBe("");
  const fn = "public.resolve_connect_landing_ministry(text,text)";
  for (const [role, ok] of [["harvest_app", true], ["harvest_worker", false]] as const) expect((await f.admin.query("select has_function_privilege($1, $2, 'execute') ok", [role, fn])).rows[0].ok, role).toBe(ok);
});
