import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Invite to serve, the invited person's side (0294), with made-up people: see the invitation, accept it, and look after only their own serving.
const views = async (page: Page, name: string) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const mode of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await page.screenshot({ path: `audit-shots/serving-${name}-${width}-${mode}.png`, fullPage: true });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${width} overflow`).toBe(true);
  }
};

test("an invited person accepts and looks after only their own serving", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await mkdir("audit-shots", { recursive: true });
  await signIn(page, `serving-leader-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Grace Owner", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/volunteers`;
  const post = async (url: string, data: unknown) => { const response = await page.request.post(url, { headers: { origin }, data }); expect(response.ok()).toBe(true); return response.json() as Promise<{ id: string }>; };
  const team = await post(api, { action: "role", name: "Welcome team" });
  const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const shift = await post(api, { action: "slot", roleId: team.id, title: "Sunday welcome", needed: 3, startsAt: `${day}T12:00:00Z`, endsAt: `${day}T14:00:00Z` });
  const email = `serving-helper-${randomUUID()}@example.invalid`;
  await post(`${api}/invitations`, { roleId: team.id, email, slotIds: [shift.id] });

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const helper = await context.newPage();
    await signIn(helper, email);
    // The link an invitation mail carries opens the Serving page on the invitation.
    await helper.goto("/account/serving#invitation=synthetic");
    const card = helper.locator('[data-serving-invitation="Welcome team"]');
    await expect(card.getByText("Grace Community Church · invited by Grace Owner")).toBeVisible();
    await expect(card.getByText("Sunday welcome")).toBeVisible();
    await expect(card.locator("[data-serving-disclosure]")).toBeVisible();
    const accept = card.getByRole("button", { name: "Accept", exact: true });
    await expect(accept).toBeDisabled();
    expect((await accept.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    await views(helper, "invitation");
    // The page's title leads; the invitation sits between it and the list.
    await helper.setViewportSize({ width: 1440, height: 900 });
    expect((await card.boundingBox())!.y).toBeGreaterThan((await helper.getByRole("heading", { name: "Serving", level: 1 }).boundingBox())!.y);
    await helper.setViewportSize({ width: 390, height: 844 });
    // "Don't invite me again" asks first.
    await card.getByRole("button", { name: "Actions for Welcome team" }).click();
    await helper.getByRole("menuitem", { name: "Don't invite me again" }).click();
    await views(helper, "block");
    await helper.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
    await expect(card).toBeVisible();
    await helper.setViewportSize({ width: 390, height: 844 });
    await card.getByRole("checkbox").check();
    await accept.click();
    const row = helper.locator('[data-serving-shift="Sunday welcome"]');
    await expect(row).toBeVisible();
    await expect(card).toHaveCount(0);
    // A church that is not listed, served without membership, is not the person's to choose: no question is asked.
    await expect(helper.locator("[data-serving-home-church]")).toHaveCount(0);

    await row.getByRole("button", { name: "Can't serve" }).click();
    await expect(row.getByText("Can't serve requested")).toBeVisible();
    await row.getByRole("button", { name: "Withdraw" }).click();
    await expect(row.getByText("Can't serve requested")).toHaveCount(0);
    const away = helper.locator("[data-serving-away]");
    await away.getByLabel("Date you are away").fill(day);
    await away.getByRole("button", { name: "Add", exact: true }).click();
    await expect(away.getByRole("button", { name: /^Remove / })).toBeVisible();
    await views(helper, "mine");

    // Nothing else of the ministry opens.
    expect((await helper.request.get(`${api}?from=${day}&to=${day}`)).status()).toBe(404);
    await helper.goto(`/workspaces/${tenant}/volunteers`);
    await expect(helper.getByRole("heading", { level: 1 })).toHaveText(/access/i);

    await helper.setViewportSize({ width: 390, height: 844 });
    await helper.goto("/account/serving");
    await helper.getByRole("button", { name: "Actions for Welcome team" }).click();
    await helper.getByRole("menuitem", { name: "Leave team" }).click();
    await helper.getByRole("alertdialog").getByRole("button", { name: "Leave team" }).click();
    await expect(helper.locator("[data-my-serving]")).toHaveCount(0);

    // Where the church can be chosen (its page answers), accepting asks once whether it is the home church.
    await post(`${api}/invitations`, { roleId: team.id, email, slotIds: [shift.id] });
    await helper.route(`**/api/account/churches/${tenant}`, (route) => route.fulfill({ json: { church: { home: false, name: "Grace Community Church" } } }));
    let chosen: unknown = null;
    await helper.route("**/api/account/home-church", (route) => { chosen = route.request().postDataJSON(); return route.fulfill({ json: { homeChurch: { id: tenant, name: "Grace Community Church", logo: null } } }); });
    await helper.goto("/account/serving");
    await helper.getByRole("checkbox").check();
    await helper.getByRole("button", { name: "Accept", exact: true }).click();
    const ask = helper.locator("[data-serving-home-church]");
    await expect(ask).toContainText("Set Grace Community Church as your home church?");
    await ask.getByRole("button", { name: "Set as home church" }).click();
    await expect(ask).toHaveCount(0);
    expect(chosen).toEqual({ tenantId: tenant });
  } finally {
    await context.close();
  }
});
