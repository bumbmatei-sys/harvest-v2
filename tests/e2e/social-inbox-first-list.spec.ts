import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import { Client } from "pg";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";

// The Inbox's first list arrives in the page itself, read by the same rules as the browser's own read. Fake provider, synthetic conversations only.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const releaseAfter = releaseSocialConnectionsAfterEach();
const names = (page: Page) => page.locator('[data-testid="list"]:visible > li').allInnerTexts().then((rows) => rows.map((row) => row.split("\n")[0]));

test("the first list is in the page, is the person's own, and the live read replaces it", async ({ page, browser }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && /hydrat|did not match/i.test(message.text())) errors.push(message.text()); });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/social`, base = `/workspaces/${tenant}/social/inbox`;
  releaseAfter(tenant);
  expect((await page.request.post(`${api}/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-instagram" } })).status()).toBe(201);

  const opened = { "sec-fetch-dest": "document" };
  const listed = page.locator('[data-testid="list"]:visible > li');
  const blocked = (route: import("@playwright/test").Route) => route.request().resourceType() === "script" ? route.abort() : route.fallback();

  // ---- A computer is sent no list with the page: nothing there changes ------------------------------------------------------
  await page.goto(base);
  await expect(listed.first()).toBeVisible();
  expect(await (await page.request.get(base, { headers: opened })).text()).not.toContain("Maria Santos");

  // ---- A returning phone: the app remembers it (written once its scripts have run) -----------------------------------------
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base);
  await expect(page.locator("[data-phone-rows]:visible")).toHaveCount(1);
  await expect.poll(async () => (await page.context().cookies()).find((cookie) => cookie.name === "harvest-narrow")?.value).toBe("1");

  // ---- A move inside the app waits for no account: the page is sent without the list, as before ------------------------------
  expect(await (await page.request.get(base, { headers: opened })).text()).toContain("Maria Santos");
  // Through the app's service worker the browser calls an opened address "navigate", not "document".
  expect(await (await page.request.get(base, { headers: { "sec-fetch-dest": "empty", "sec-fetch-mode": "navigate" } })).text()).toContain("Maria Santos");
  expect(await (await page.request.get(base, { headers: { rsc: "1", "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" } })).text()).not.toContain("Maria Santos");

  // ---- Before any script has run: the rows are there --------------------------------------------------------------------
  await page.route("**/_next/static/**", blocked);
  await page.goto(base);
  await expect(listed.first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("[data-phone-rows]:visible")).toHaveCount(1);
  const sent = await names(page);
  await page.unroute("**/_next/static/**", blocked);

  // ---- With scripts: no skeleton and no empty moment while the live read is on its way, and the same order -----------------
  await page.addInitScript(() => {
    const seen = window as unknown as { __rows: number; __lost: number };
    seen.__rows = 0; seen.__lost = 0;
    new MutationObserver(() => {
      const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="list"] > li')].filter((row) => row.checkVisibility()).length;
      if (seen.__rows && !rows) seen.__lost += 1;
      if (rows) seen.__rows = rows;
    }).observe(document, { childList: true, subtree: true, attributes: true });
  });
  const live = page.waitForResponse((response) => response.url().endsWith(`${api}/inbox`) && response.request().method() === "POST");
  await page.goto(base);
  await live;
  await expect(listed.first()).toBeVisible();
  expect(await names(page)).toEqual(sent);
  expect(await page.evaluate(() => (window as unknown as { __lost: number }).__lost)).toBe(0);

  // ---- The live read wins: what it no longer holds is gone --------------------------------------------------------------
  // The development server starts the browser's read twice and drops the first, which may be gone by the time it is answered here.
  await page.route(`**${api}/inbox`, async (route) => {
    const response = await route.fetch().catch(() => null);
    if (!response) return;
    const body = await response.json() as { items: unknown[] };
    await route.fulfill({ response, json: { ...body, items: [], nextCursor: null } }).catch(() => undefined);
  });
  await page.goto(base);
  await expect(page.locator('[data-testid="list-empty"]:visible')).toBeVisible();
  await expect(page.locator('[data-testid="list"]:visible')).toHaveCount(0);
  await page.unrouteAll({ behavior: "wait" });

  // ---- An old list never stays: when the live read fails, the list sent with the page is replaced by the error --------------------
  await page.route(`**${api}/inbox`, (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }).catch(() => undefined));
  await page.goto(base);
  await expect(page.locator('[data-testid="list-error"]:visible')).toBeVisible();
  await expect(page.locator('[data-testid="list"]:visible')).toHaveCount(0);
  await page.unrouteAll({ behavior: "wait" });

  // ---- A tap made before the scripts are ready is not lost ------------------------------------------------------------------
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const slow = async (route: import("@playwright/test").Route) => { if (route.request().resourceType() === "script") await held; await route.fallback(); };
  await page.route("**/_next/static/**", slow);
  await page.goto(base, { waitUntil: "commit" });
  await page.locator('[data-testid="row"]:visible').filter({ hasText: "Maria Santos" }).click();
  release();
  await expect(page.getByTestId("thread-title")).toHaveText("Maria Santos");
  await page.unroute("**/_next/static/**", slow);
  expect(errors).toEqual([]);

  // ---- Only for those who may see it: someone outside the ministry gets no row in the page --------------------------------------
  const stranger = await browser.newPage({ baseURL: origin });
  await signIn(stranger);
  const html = await (await stranger.request.get(base, { headers: opened })).text();
  expect(html).not.toContain("Maria Santos");
  await stranger.close();
  expect(await (await page.request.get(base, { headers: opened })).text()).toContain("Maria Santos");
  // A member whose role has no social inbox: the same.
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    await admin.query("update workspace_members set role_id='member' where tenant_id=$1", [tenant]);
  } finally { await admin.end(); }
  expect(await (await page.request.get(base, { headers: opened })).text()).not.toContain("Maria Santos");
});
