import { randomUUID } from "node:crypto";
import { expect as baseExpect, test } from "./helpers/test";
import type { Page } from "@playwright/test";
import { origin, signIn } from "./helpers/session";

// Long titles and names, and amounts in the millions, stay inside their places.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 }, locale: "en-US" });

const shot = async (page: Page, name: string) => { if (process.env.B5_SHOTS) await page.screenshot({ path: `${process.env.B5_SHOTS}/${name}.png`, animations: "disabled" }); };
/** Soft, so one run reports every place. */
const check = expect.soft;

test("long names and large amounts stay inside their places", async ({ page }) => {
  test.setTimeout(480_000);
  await signIn(page, `layout-${randomUUID()}@example.invalid`);
  const headers = { origin };
  const post = (url: string, data: unknown) => page.request.post(url, { headers: { ...headers, "idempotency-key": randomUUID() }, data, timeout: 120_000 });
  const tenant = ((await (await post("/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()) as { tenantId: string }).tenantId;
  const api = `/api/workspaces/${tenant}`;

  const blog = `${api}/blog`;
  const settings = (await (await page.request.get(blog)).json()) as { version?: number; settings?: { version: number } };
  expect((await page.request.put(blog, { headers, data: { version: settings.settings?.version ?? settings.version ?? 0, handle: `grace-${Date.now().toString(36)}`, title: "Grace notes" } })).ok()).toBe(true);
  const draft = (await (await page.request.post(`${blog}/posts`, { headers })).json()) as { id: string; version: number };
  const long = "How our small groups learned to pray for the whole neighbourhood through a long winter and what we would do differently next time";
  expect((await page.request.put(`${blog}/posts/${draft.id}`, { headers, data: { version: draft.version, title: long, slug: "neighbourhood", excerpt: "", body: { type: "doc", content: [{ type: "paragraph" }] } } })).ok()).toBe(true);

  const name = "Rebuilding the community kitchen and the youth rooms after the spring floods in the lower town";
  const fund = (await (await post(`${api}/fundraising`, { title: name, goalCents: "2345678900", currency: "EUR" })).json()) as { id: string };
  const person = (await (await post(`${api}/contacts`, { name: "Ada Stone", email: `ada-${randomUUID().slice(0, 6)}@example.test` })).json()) as { id: string };
  expect((await post(`${api}/fundraising/${fund.id}/gifts`, { amountCents: "1234567800", giftDate: new Date().toISOString().slice(0, 10), contactId: person.id, confirmed: true })).ok()).toBe(true);

  await page.goto(`/workspaces/${tenant}/blog`);
  const table = page.locator('[data-slot="data-table-results"]').filter({ visible: true });
  await expect(table.getByRole("link", { name: long }).first()).toBeVisible();
  await shot(page, "articles-1440");
  check(await table.locator("table").evaluate((node) => node.getBoundingClientRect().width - node.closest('[data-slot="data-table-results"]')!.clientWidth), "articles table").toBeLessThanOrEqual(0);

  await page.goto(`/workspaces/${tenant}/giving/ledger`);
  const chart = page.getByTestId("report-chart-ledger-months");
  await expect(chart.locator("svg text").filter({ hasText: "€" }).first()).toBeVisible();
  await shot(page, "finance-1440");
  const cut = await chart.evaluate((node) => { const left = node.getBoundingClientRect().left; return [...node.querySelectorAll("svg text")].filter((text) => text.getBoundingClientRect().left < left - 0.5).map((text) => text.textContent); });
  check(cut, "side numbers cut").toEqual([]);

  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/workspaces/${tenant}/giving/fundraising/${fund.id}`);
    const stats = page.locator("[data-fundraising-stats]").filter({ visible: true });
    await expect(stats).toBeVisible();
    await shot(page, `fundraiser-${width}`);
    // Each amount is one line inside its box.
    const broken = await stats.locator("[data-stat-amount]").evaluateAll((nodes) => nodes.filter((node) => {
      const range = document.createRange(); range.selectNodeContents(node);
      const lines = new Set([...range.getClientRects()].filter((rect) => rect.width > 1).map((rect) => Math.round(rect.bottom / 8)));
      return lines.size > 1 || node.scrollWidth > node.clientWidth;
    }).map((node) => node.textContent));
    check(await stats.locator("[data-stat-amount]").count()).toBe(3);
    check(broken, `amounts at ${width}`).toEqual([]);
  }

  await page.setViewportSize({ width: 360, height: 800 });
  const userId = ((await (await page.request.get("/api/auth/get-session")).json()) as { user: { id: string } }).user.id;
  for (let n = 0; n < 15; n++) expect((await post(`${api}/crm/tasks`, { title: `Call ${n}`, assigneeUserId: userId, dueAt: new Date(Date.now() - 86_400_000).toISOString() })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/home`);
  const cards = page.locator("[data-home-quick-card]").filter({ visible: true });
  await expect(cards.first()).toContainText("15");
  await shot(page, "home-360");
  check(await cards.evaluateAll((nodes) => nodes.flatMap((node) => [...node.querySelectorAll("span")].filter((span) => span.scrollWidth > span.clientWidth).map((span) => span.textContent))), "home cards").toEqual([]);

  expect((await post(`${api}/campaigns`, { name, type: "custom_project" })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/giving/ledger/budget`);
  const picker = page.locator("#money-project");
  await expect(picker).toContainText("Rebuilding");
  await shot(page, "budget-360");
  // The name ends in "…" rather than being cut through.
  check(await picker.locator('[data-slot="select-value"]').evaluate((node) => getComputedStyle(node).textOverflow === "ellipsis" && node.getBoundingClientRect().right <= node.parentElement!.getBoundingClientRect().right), "picker").toBe(true);
});
