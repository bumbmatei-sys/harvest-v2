import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Ministry app UI walk (23 Dec 2026): phone headers name the page, empty screens offer their button once, and a page that is not open yet says why.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

test("phone header names the page; drafts and requests say one thing once", async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Walk Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, name] of [["giving/gifts", "Gifts"], ["giving/recurring", "Recurring gifts"], ["giving/ways-to-give", "Ways to give"], ["connect/follow-up", "Follow-up"], ["crm/people", "People"], ["giving/fundraising", "Fundraising"], ["volunteers", "Volunteers"]] as const) {
    await page.goto(`${root}/${path}`);
    // Ways to give is one full screen with its own back button, so its name stands in the page header, not beside the profile.
    const title = path === "giving/ways-to-give" ? page.locator("[data-shell-header] [data-title-words]") : page.locator("[data-phone-destination]");
    await expect(title, path).toBeVisible();
    await expect(title, path).toHaveText(name);
  }
  // Follow-up has no search, so its ••• stands in the top header beside the bell, not on a row of its own.
  await page.goto(`${root}/connect/follow-up`);
  await page.locator("[data-phone-header-row] [data-phone-more]").click();
  await expect(page.getByRole("dialog", { name: "Follow-up" }).getByRole("button", { name: "Open cases" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("main [data-phone-more]")).toHaveCount(0);
  // Requests: not open until the church is verified and listed; its owner gets the reason and the way there.
  const requests = await page.goto(`${root}/requests`);
  if (requests?.status() !== 404) {
    await expect(page.getByRole("heading", { name: "Requests open once your church is verified and listed.", level: 2 })).toBeVisible();
    await expect(page.locator("main").getByRole("link", { name: "Church profile" })).toHaveAttribute("href", `${root}/church-profile`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${root}/campaigns/drafts`);
  await expect(page.getByRole("heading", { name: "No drafts", level: 2 })).toBeVisible();
  await expect(page.locator("main").getByRole("link", { name: "New project" })).toHaveCount(1);
});

test("a new gift or expense never shows a currency before the ministry's own is known", async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Euro Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/giving`;
  expect((await page.request.post(`${api}/gifts`, { headers: { origin, "idempotency-key": "walk-gift" }, data: { amountCents: "2500", currency: "EUR", giftDate: "2026-11-21", fundName: "Missions", confirmed: true } })).ok()).toBe(true);
  expect((await page.request.post(`${api}/ledger/expenses`, { headers: { origin, "idempotency-key": "walk-expense" }, data: { amountCents: "400", currency: "EUR", date: "2026-11-22", category: "Printing" } })).ok()).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  // Every held request is let go together: the page may ask more than once.
  const held: (() => void)[] = [], release = () => held.splice(0).forEach((done) => done());
  await page.route(/\/giving\/(gifts\?limit=1|ledger$)/, async (route) => { await new Promise<void>((done) => { held.push(done); }); await route.continue(); });
  for (const [kind, save] of [["gift", "Record gift"], ["expense", "Add expense"]] as const) {
    await page.goto(`/workspaces/${tenant}/home`);
    const plus = page.locator("[data-phone-create]").filter({ visible: true }).first();
    await expect.poll(() => plus.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
    await plus.click();
    await page.locator(`[data-create-kind="${kind}"]`).click();
    const form = page.locator(`[data-quick-create="${kind}"]`);
    await expect(form.getByLabel("Currency")).toHaveValue("");
    // Everything else that is required is filled, so only the currency holds the button back.
    await form.getByLabel(/^Amount/).fill("10");
    if (kind === "gift") await form.getByRole("checkbox").check();
    else await form.getByLabel("Category").fill("Printing");
    await expect(form.getByRole("button", { name: save, exact: true })).toBeDisabled();
    const place = async () => Math.round((await form.getByLabel("Currency").boundingBox())!.y);
    const before = await place();
    release();
    await expect(form.getByLabel("Currency")).toHaveValue("EUR");
    await expect(form.getByRole("button", { name: save, exact: true })).toBeEnabled();
    // Nothing moved when the currency arrived.
    await expect.poll(place).toBe(before);
  }
  // A choice made while the answer is still on its way stays.
  await page.goto(`/workspaces/${tenant}/home`);
  const plus = page.locator("[data-phone-create]").filter({ visible: true }).first();
  await expect.poll(() => plus.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")))).toBe(true);
  await plus.click();
  await page.locator('[data-create-kind="expense"]').click();
  const form = page.locator('[data-quick-create="expense"]');
  await form.getByLabel("Currency").selectOption("GBP");
  release();
  await page.waitForTimeout(1500);
  await expect(form.getByLabel("Currency")).toHaveValue("GBP");
});

test("desktop: nothing is shown twice on Home, and an empty Recurring gifts is just the drawing", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Synthetic Walker", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Twice Church", audience: "church" } })).json()).tenantId as string;
  const me = ((await (await page.request.get(`/api/workspaces/${tenant}/crm/tasks?assignee=any`)).json()) as { members: { id: string }[] }).members[0]!.id;
  expect((await page.request.post(`/api/workspaces/${tenant}/crm/tasks`, { headers: { origin }, data: { title: "Call the synthetic family", assigneeUserId: me, dueAt: new Date(Date.now() - 26 * 3_600_000).toISOString() } })).status()).toBe(201);
  await page.goto(`/workspaces/${tenant}/home`);
  await expect(page.locator("main").getByText("Call the synthetic family").filter({ visible: true })).toHaveCount(1);
  await page.goto(`/workspaces/${tenant}/giving/recurring`);
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Recurring gifts", level: 1 })).toBeVisible();
  await expect(main.locator("[data-recurring-summary]")).toHaveCount(0);
  await expect(main.getByRole("searchbox")).toHaveCount(0);
});
