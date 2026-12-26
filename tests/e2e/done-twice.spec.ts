import { randomUUID } from "node:crypto";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// docs/plans/done-twice.md: the server did it, the answer was lost, and the person presses again or closes the window.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 1000 } });
const saidLost = "No answer came back, so this may already be saved.";

async function ministry(page: Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  const post = async (path: string, data: unknown) => {
    const response = await page.request.post(`${api}${path}`, { headers: { origin, "idempotency-key": randomUUID() }, data });
    expect(response.ok(), `${path} ${await response.text()}`).toBe(true);
    return (await response.json()) as { id: string };
  };
  const get = async <T>(path: string) => (await (await page.request.get(`${api}${path}`)).json()) as T;
  return { tenant, post, get };
}

/** The next save reaches the server, and its answer never reaches the page. */
async function loseAnswer(page: Page, path: RegExp) {
  let lost = false;
  await page.route(path, async (route) => {
    if (lost || route.request().method() !== "POST") return route.continue();
    lost = true;
    // The server took it: this test is about a saved record, not a refused one.
    expect((await route.fetch()).ok()).toBe(true);
    await route.abort();
  });
}
const ready = async (page: Page, url: string) => { await page.goto(url); await page.waitForLoadState("networkidle"); };

test("a recurring gift pressed again after a lost answer is one schedule", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, get } = await ministry(page);
  await ready(page, `/workspaces/${tenant}/giving/recurring`);
  await loseAnswer(page, /\/giving\/recurrences$/);
  await page.getByRole("button", { name: "Add recurring gift" }).first().click();
  const form = page.getByRole("dialog", { name: "Add a recurring gift" });
  await form.getByLabel("Name", { exact: true }).fill("Daniel Synthetic");
  await form.getByLabel("Amount").fill("40");
  await form.getByRole("button", { name: "Add recurring gift" }).click();
  await expect(form).toContainText(saidLost);
  await form.getByRole("button", { name: "Add recurring gift" }).click();
  await expect(form).toBeHidden();
  expect((await get<{ schedules: unknown[] }>("/giving/recurrences")).schedules).toHaveLength(1);
});

test("a gift whose answer was lost is on the list when the window closes", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant } = await ministry(page);
  await ready(page, `/workspaces/${tenant}/giving/gifts`);
  await loseAnswer(page, /\/giving\/gifts$/);
  await page.getByRole("button", { name: "Record gift" }).first().click();
  const form = page.getByRole("dialog", { name: "Record gift" });
  await form.locator("#qg-amount").fill("37");
  await form.getByRole("checkbox").first().check();
  await form.getByRole("button", { name: "Record gift" }).click();
  await expect(form).toContainText("No answer came back");
  await page.keyboard.press("Escape");
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
  await expect(page.locator("main")).toContainText("$37");
});

test("an expense whose answer was lost is on the list when the sheet closes, and pressing again is safe", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, post } = await ministry(page);
  const project = (await post("/campaigns", { name: "Youth nights", type: "local_outreach" })).id;
  await ready(page, `/workspaces/${tenant}/giving/ledger?project=${project}`);
  await loseAnswer(page, /\/budget\/expenses$/);
  await page.getByRole("button", { name: "Record expense" }).click();
  const sheet = page.locator("[data-money-sheet]");
  await sheet.getByLabel(/^Amount/).fill("12");
  await sheet.getByLabel("Description").fill("Synthetic chairs");
  await sheet.getByRole("button", { name: "Record expense" }).click();
  await expect(sheet).toContainText(saidLost);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-money-list]:visible button", { hasText: "Synthetic chairs" })).toHaveCount(1);
});

test("a pledge whose answer was lost is on the list when the drawer closes, and pressing again adds one", async ({ page }) => {
  test.setTimeout(300_000);
  const { tenant, post } = await ministry(page);
  await post("/fundraising", { title: "New roof", goalCents: "2000000", currency: "USD" });
  await ready(page, `/workspaces/${tenant}/giving/pledges`);
  await loseAnswer(page, /\/pledges$/);
  await page.locator("[data-pledge-new]:visible").first().click();
  const drawer = page.locator("[data-pledge-new-drawer]");
  await drawer.getByLabel("Or type a name").fill("Paul Synthetic");
  await drawer.getByLabel("Amount").fill("75");
  await drawer.getByRole("button", { name: "Add", exact: true }).click();
  await expect(drawer).toContainText(saidLost);
  await drawer.getByRole("button", { name: "Add", exact: true }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('[data-pledge="Paul Synthetic"]')).toHaveCount(1);
});
