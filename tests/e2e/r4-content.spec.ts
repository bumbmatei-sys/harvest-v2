import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import type { Page } from "@playwright/test";
import { defaultBrand } from "../../src/lib/email/blocks";
import { templateDocument } from "../../src/lib/email/templates";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// Publish's Content list: social posts, newsletters and articles in one place. Synthetic data and the test providers only; screenshots go to
// audit-shots/, never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the list ships with the unified menu");
const releaseAfter = releaseSocialConnectionsAfterEach();
const dir = process.env.R4_SHOTS ?? "audit-shots";
const post = (page: Page, url: string, data: unknown) => page.request.post(url, { headers: { origin }, data, timeout: 120_000 });

async function audit(page: Page, name: string, width: number) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (width < 1024) expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${width}-${mode}.png` });
  }
}

test("Publish content: one list of posts, newsletters and articles, narrowed and paged on the server, on phone and desktop", async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  const email = await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  releaseAfter(tenant);
  const root = `/workspaces/${tenant}`, api = `/api${root}`;
  // Twenty older articles, so that "Load more" has a second page and the oldest is found only by a search on the server.
  const articles: string[] = [];
  for (let n = 1; n <= 20; n++) articles.push(((await (await post(page, `${api}/blog/posts`, {})).json()) as { id: string }).id);
  const campaign = await post(page, `${api}/newsletter/campaigns`, { name: "December update", subject: "What is on", selection: { listIds: [] }, content: templateDocument("welcome", { ...defaultBrand, address: "1 Sample Street" }) });
  expect(campaign.ok(), await campaign.text()).toBe(true);
  const link = await post(page, `${api}/social/connections`, { provider: "fake", credential: "harvest-test-credential", accountRef: "test-facebook" });
  expect(link.status()).toBe(201);
  const connection = (await link.json()).connection.id as string;
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  const owner = (await admin.query("select id from users where email=$1", [email])).rows[0].id as string;
  await admin.query("begin"); await admin.query("set local session_replication_role = replica");
  await admin.query("update social_connections set external_account_ref=$1 where id=$2", [`content-${randomUUID()}`, connection]);
  for (const [status, content] of [["published", "Sunday service photos"], ["failed", "Youth night reminder"]] as const)
    await admin.query(`insert into social_posts (tenant_id,id,connection_id,status,content,idempotency_key,provider_post_ref,published_at,last_error_code,first_attempt_at,attempts,created_by)
      values ($1,$2,$3,$4,$5,$6,case when $4='published' then $6 end,case when $4='published' then now() end,case when $4='failed' then 'PROVIDER_UNAVAILABLE' end,now(),1,$7)`,
      [tenant, randomUUID(), connection, status, content, `content-${randomUUID()}`, owner]);
  for (const [index, id] of articles.entries()) await admin.query("update blog_posts set title=$1 where id=$2", [index === 0 ? "Harvest festival story" : `Weekly reflection ${index + 1}`, id]);
  await admin.query("commit"); await admin.end();

  const main = page.locator("main"), rows = main.locator("[data-content-row]");
  await page.goto(`${root}/content`);
  await expect(rows).toHaveCount(20);
  await expect(rows.filter({ hasText: "Youth night reminder" })).toContainText("Social post · Failed");
  await expect(rows.filter({ hasText: "December update" })).toContainText("Newsletter · Draft");
  await audit(page, "content", 390);
  await main.getByRole("button", { name: "Load more" }).click();
  await expect(rows).toHaveCount(23);
  await expect(main.getByRole("button", { name: "Load more" })).toHaveCount(0);

  await main.getByRole("button", { name: "Published", exact: true }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Sunday service photos");
  await main.getByRole("button", { name: "All", exact: true }).click();
  await expect(rows).toHaveCount(20);
  // The oldest article is past the first page: only a search on the server finds it.
  await main.getByRole("searchbox", { name: "Search content…" }).fill("harvest festival");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Harvest festival story");
  await rows.getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`${root}/blog/`));

  // A post that has left its draft opens in the calendar, on its date.
  await page.goto(`${root}/content`);
  await rows.filter({ hasText: "Sunday service photos" }).getByRole("link").click();
  await expect(page.getByTestId("post-dialog")).toContainText("Sunday service photos");

  // A source that cannot be read is named, and the others stay.
  await page.route("**/content?**", async (route) => {
    const response = await route.fetch({ maxRetries: 1 }), body = await response.json();
    await route.fulfill({ response, json: { ...body, items: body.items.filter((item: { source: string }) => item.source !== "email"), failed: ["email"] } });
  });
  await page.goto(`${root}/content`);
  await main.getByRole("button", { name: "Drafts", exact: true }).click();
  await expect(main.locator('[data-content-failed="email"]')).toContainText("Newsletters couldn't be loaded.");
  await expect(main.locator('[data-content-failed="email"]').getByRole("button", { name: "Try again" })).toBeVisible();
  await page.unrouteAll({ behavior: "wait" });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${root}/content`);
  await expect(page.getByRole("table", { name: "Content" }).getByRole("row")).toHaveCount(21);
  await audit(page, "content", 1440);
  await page.locator("main").getByRole("button", { name: "Create", exact: true }).filter({ visible: true }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["New social post", "New newsletter", "New article"]);
  expect(errors).toEqual([]);
});
