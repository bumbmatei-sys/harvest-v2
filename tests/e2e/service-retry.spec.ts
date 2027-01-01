import { randomUUID } from "node:crypto";
import { loseAnswer, saidLost } from "./helpers/lose-answer";
import { expect as baseExpect, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Services and teams (docs/plans/done-twice.md D2): the server did it, the answer was lost, and the person presses again.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });

async function church(page: Page) {
  await signIn(page, `service-retry-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Hope Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  const get = async <T>(path: string) => (await (await page.request.get(`${api}${path}`)).json()) as T;
  const post = async (path: string, data: unknown) => {
    const response = await page.request.post(`${api}${path}`, { headers: { origin }, data });
    expect(response.ok(), `${path} ${await response.text()}`).toBe(true);
    return (await response.json()) as { id: string };
  };
  return { tenant, get, post };
}

test("a service, a saved order and a new team pressed again after a lost answer are each made once", async ({ page }) => {
  test.setTimeout(600_000);
  const { tenant, get } = await church(page);

  await page.goto(`/workspaces/${tenant}/services`);
  await page.waitForLoadState("networkidle");
  await loseAnswer(page, /\/services$/);
  await page.locator("[data-service-new]").locator("visible=true").click();
  const drawer = page.locator("[data-service-new-drawer]");
  await drawer.getByLabel("Name").fill("Sunday service");
  await drawer.getByRole("button", { name: "Create", exact: true }).click();
  await expect(drawer.getByRole("alert")).toHaveText(new RegExp(saidLost));
  await drawer.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/services/[0-9a-f-]+$`));
  expect((await get<{ coming: unknown[] }>("/services")).coming).toHaveLength(1);

  await page.waitForLoadState("networkidle");
  await loseAnswer(page, /\/service-orders$/);
  await page.locator("[data-service-add]").click();
  const part = page.locator("[data-service-part-drawer]");
  await part.getByRole("textbox", { name: "Title" }).fill("Opening song");
  await part.getByRole("button", { name: "Add to the service" }).click();
  await expect(part).toHaveCount(0);
  await page.getByRole("button", { name: "More" }).locator("visible=true").click();
  await page.getByRole("button", { name: "Save as a saved order" }).click();
  const order = page.getByRole("dialog").filter({ has: page.getByLabel("Name of the order") });
  await order.getByRole("button", { name: "Save as a saved order" }).click();
  await expect(page.getByText(saidLost).first()).toBeVisible();
  await order.getByRole("button", { name: "Save as a saved order" }).click();
  await expect(page.getByText("Order saved")).toBeVisible();
  expect((await get<{ orders: unknown[] }>("/services")).orders).toHaveLength(1);

  await loseAnswer(page, /\/volunteers$/);
  await page.getByRole("button", { name: "New team" }).locator("visible=true").click();
  const form = page.locator("[data-role-dialog]");
  await form.getByLabel("Name").fill("Welcome");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(saidLost).last()).toBeVisible();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  expect((await get<{ roles: unknown[] }>("/volunteers?from=2027-01-01&to=2027-01-31")).roles).toHaveLength(1);
});

test("after a lost answer and a closed window, the next order, team, shift and gift are the new ones", async ({ page }) => {
  test.setTimeout(600_000);
  const { tenant, get, post } = await church(page);
  const service = await post("/services", { title: "Sunday service", startsAt: "2027-01-10T09:00:00.000Z", from: null });
  const roof = await (await page.request.post(`/api/workspaces/${tenant}/fundraising`, { headers: { origin, "idempotency-key": randomUUID() }, data: { title: "New roof", goalCents: "200000", currency: "USD" } })).json() as { id: string };
  const close = async (window: Locator) => {
    await page.keyboard.press("Escape");
    const discard = page.getByRole("alertdialog").getByRole("button", { name: "Discard" });
    await discard.click({ timeout: 3_000 }).catch(() => {});
    await expect(window).toHaveCount(0);
  };

  await page.goto(`/workspaces/${tenant}/services/${service.id}`);
  await page.waitForLoadState("networkidle");
  const part = page.locator("[data-service-part-drawer]");
  const addPart = async (title: string) => {
    await page.locator("[data-service-add]").click();
    await part.getByRole("textbox", { name: "Title" }).fill(title);
    await part.getByRole("button", { name: "Add to the service" }).click();
    await expect(part).toHaveCount(0);
  };
  const order = page.getByRole("dialog").filter({ has: page.getByLabel("Name of the order") });
  const openOrder = async () => {
    await page.getByRole("button", { name: "More" }).locator("visible=true").click();
    await page.getByRole("button", { name: "Save as a saved order" }).click();
  };
  await addPart("Opening song");
  await loseAnswer(page, /\/service-orders$/);
  await openOrder();
  await order.getByRole("button", { name: "Save as a saved order" }).click();
  await expect(page.getByText(saidLost).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(order).toHaveCount(0);
  await addPart("Sermon");
  await openOrder();
  await order.getByRole("button", { name: "Save as a saved order" }).click();
  await expect(page.getByText("Order saved")).toBeVisible();
  await expect.poll(async () => (await get<{ orders: { parts: number }[] }>("/services")).orders.map((item) => item.parts).sort()).toEqual([1, 2]);

  const teams = async () => (await get<{ roles: { name: string }[] }>("/volunteers?from=2027-01-01&to=2027-01-31")).roles.map((role) => role.name).sort();
  const team = page.locator("[data-role-dialog]");
  await loseAnswer(page, /\/volunteers$/);
  await page.getByRole("button", { name: "New team" }).locator("visible=true").click();
  await team.getByLabel("Name").fill("Welcome");
  await team.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(saidLost).last()).toBeVisible();
  await close(team);
  await page.reload();
  await page.getByRole("button", { name: "Add a team" }).click();
  await page.getByRole("button", { name: "New team" }).locator("visible=true").click();
  await team.getByLabel("Name").fill("Kids");
  await team.getByRole("button", { name: "Save" }).click();
  await expect(team).toHaveCount(0);
  expect(await teams()).toEqual(["Kids", "Welcome"]);

  // The same window, closed and opened again without leaving the page.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/workspaces/${tenant}/volunteers?tab=teams`);
  await page.waitForLoadState("networkidle");
  const newTeam = async (name: string) => {
    await page.getByRole("button", { name: "New team" }).locator("visible=true").first().click();
    await team.getByLabel("Name").fill(name);
    await team.getByRole("button", { name: "Save" }).click();
  };
  await loseAnswer(page, /\/volunteers$/);
  await newTeam("Ushers");
  await expect(page.getByText(saidLost).last()).toBeVisible();
  await close(team);
  await newTeam("Choir");
  await expect(team).toHaveCount(0);
  expect(await teams()).toEqual(["Choir", "Kids", "Ushers", "Welcome"]);
  // The one whose answer was lost, entered again: it is that team, not a second one.
  await newTeam("Ushers");
  await expect(team).toHaveCount(0);
  expect(await teams()).toEqual(["Choir", "Kids", "Ushers", "Welcome"]);

  await page.goto(`/workspaces/${tenant}/volunteers?tab=rota&day=2027-01-10`);
  await page.waitForLoadState("networkidle");
  const shift = page.getByRole("dialog", { name: "New shift" });
  const newShift = async (title: string) => {
    await page.locator("[data-volunteers-add]").click();
    await shift.getByLabel("Title").fill(title);
    await shift.getByLabel("Start time").fill("09:00");
    await shift.getByLabel("End time").fill("11:00");
    await shift.getByRole("button", { name: "Save" }).click();
  };
  await loseAnswer(page, /\/volunteers$/);
  await newShift("Set up chairs");
  await expect(page.getByText(saidLost).last()).toBeVisible();
  await close(shift);
  await newShift("Make coffee");
  await expect(shift).toHaveCount(0);
  await expect(page.locator('[data-shift-row="Make coffee"]')).toBeVisible();
  await newShift("Set up chairs");
  await expect(shift).toHaveCount(0);
  await expect(page.locator('[data-shift-row="Set up chairs"]')).toHaveCount(1);

  await page.goto(`/workspaces/${tenant}/giving/fundraising/${roof.id}`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const gift = page.getByRole("dialog", { name: "Record a confirmed gift" });
  const record = async (amount: string) => {
    await page.getByRole("button", { name: "Record gift" }).click();
    await gift.getByLabel("Amount").fill(amount);
    await gift.getByLabel("Our ministry confirmed this gift outside Harvest.").check();
    await gift.getByRole("button", { name: "Record gift" }).click();
  };
  await loseAnswer(page, /\/gifts$/);
  await record("30");
  await expect(gift.getByRole("alert")).toBeVisible();
  await close(gift);
  await record("45");
  await expect(gift).toHaveCount(0);
  await expect(page.getByText("$75").first()).toBeVisible();

  // The entry whose answer was lost, typed again: asked first, and nothing is recorded unless the person says so.
  const question = page.getByRole("alertdialog").filter({ hasText: "This gift may already be recorded." });
  const gifts = async () => (await get<unknown[]>(`/fundraising/${roof.id}/gifts`)).length;
  await record("30");
  await question.getByRole("button", { name: "Cancel" }).click();
  await expect(question).toHaveCount(0);
  await expect(gift.getByLabel("Amount")).toHaveValue("30");
  expect(await gifts()).toBe(2);
  await gift.getByRole("button", { name: "Record gift" }).click();
  await question.getByRole("button", { name: "Record another" }).click();
  await expect(gift).toHaveCount(0);
  expect(await gifts()).toBe(3);

  // The same for a pledge.
  const pledge = page.getByRole("dialog", { name: "Record a pledge" });
  const pledged = async () => {
    await page.getByRole("button", { name: "Record pledge" }).click();
    await pledge.getByLabel("Amount").fill("60");
    await pledge.getByRole("button", { name: "Record pledge" }).click();
  };
  await loseAnswer(page, /\/pledges$/);
  await pledged();
  await expect(pledge.getByRole("alert")).toContainText(saidLost);
  await close(pledge);
  await pledged();
  await expect(page.getByRole("alertdialog").filter({ hasText: "This pledge may already be recorded." })).toBeVisible();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  await close(pledge);

  // Closing with no connection keeps the page.
  await loseAnswer(page, /\/gifts$/);
  await record("12");
  await expect(gift.getByRole("alert")).toContainText(saidLost);
  await page.context().setOffline(true);
  await close(gift);
  await page.waitForTimeout(2_000);
  await expect(page.getByRole("button", { name: "Record gift" })).toBeVisible();
  await page.context().setOffline(false);
});
