import { readFileSync } from "node:fs";
import { Client } from "pg";
import { adsSynced, adsWorkspace, expect, releaseAfterEach, showAds } from "./helpers/ads";
import { test } from "./helpers/test";
import { signIn } from "./helpers/session";

// An unfinished ad waits on the device under the person it belongs to (src/lib/device-names.ts).
test.use({ viewport: { width: 1280, height: 900 } });
const release = releaseAfterEach();

test("a colleague never gets another person's unfinished ad, from an old tab or on landing", async ({ page, context }) => {
  test.setTimeout(600_000);
  const tenant = await adsWorkspace(page, release);
  await adsSynced(page, tenant);
  const address = `/workspaces/${tenant}/social/ads/new`;
  await page.goto(address, { timeout: 180_000 });
  const name = page.getByLabel("Name", { exact: true });
  await expect(name).toBeVisible({ timeout: 180_000 });
  await expect(name).toHaveValue("");
  await name.fill("Words of the first person");
  const kept = () => page.evaluate(() => Object.values(localStorage).join(" "));
  await expect.poll(kept).toContain("Words of the first person");

  // A colleague signs in on the same browser; the first tab stays open and writes again.
  const colleague = await context.newPage();
  await context.clearCookies();
  const email = await signIn(colleague);
  await showAds(colleague);
  const admin = new Client({ connectionString: readFileSync(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  await admin.query("insert into workspace_members(tenant_id,user_id,role_id) select $1,id,'admin' from users where email=$2", [tenant, email]);
  await admin.end();
  await colleague.goto("/account/profile", { timeout: 180_000 });
  await name.fill("Words typed in the old tab");
  await expect.poll(kept).toContain("Words typed in the old tab");

  // Landing straight on the page shows nothing of it.
  await colleague.goto(address, { timeout: 180_000 });
  const theirs = colleague.getByLabel("Name", { exact: true });
  const read = colleague.locator("[data-ads-wizard-ready]");
  await expect(read).toBeAttached({ timeout: 180_000 });
  await expect(theirs).toHaveValue("");
  await expect(colleague.getByText(/Words (of|typed)/)).toHaveCount(0);

  // An entry under the earlier name, with no person in it, is removed unread.
  const earlier = `ads-create-draft:${tenant}`;
  await colleague.evaluate((key) => localStorage.setItem(key, Object.entries(localStorage).find(([name]) => name.startsWith(`${key}:`))![1]), earlier);
  await colleague.reload();
  await expect(read).toBeAttached({ timeout: 180_000 });
  await expect(theirs).toHaveValue("");
  await expect.poll(() => colleague.evaluate((key) => localStorage.getItem(key), earlier)).toBeNull();
});
