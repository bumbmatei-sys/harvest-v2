import { randomUUID } from "node:crypto";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The order editor never loses, keeps or brings back a change the person did not mean (second review of #929).
test.use({ actionTimeout: 30000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = baseExpect.configure({ timeout: 30000 });

async function start(page: Page, titles: string[]) {
  await signIn(page, `keeps-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Hope Church", audience: "church" } })).json()).tenantId as string;
  const id = (await (await page.request.post(`/api/workspaces/${tenant}/services`, { headers: { origin }, data: { title: "Sunday service", startsAt: "2027-01-10T09:00:00.000Z", from: null } })).json()).id as string;
  const api = `/api/workspaces/${tenant}/services/${id}`;
  const parts = titles.map((title) => ({ kind: "other", title, minutes: 5, who: "", roleId: null, songKey: null, note: "", noteShared: false }));
  expect((await page.request.put(api, { headers: { origin }, data: { version: 1, title: "Sunday service", startsAt: "2027-01-10T09:00:00.000Z", arriveMinutes: 45, parts } })).ok()).toBe(true);
  const stored = async () => (await (await page.request.get(api)).json()).service as { title: string; parts: { title: string; note: string }[] };
  await page.goto(`/workspaces/${tenant}/services`);
  await page.locator("[data-service-next]").click();
  await expect(page.locator("[data-service-part]")).toHaveCount(titles.length);
  return { tenant, api, stored, list: `/workspaces/${tenant}/services`, names: async () => (await stored()).parts.map((part) => part.title) };
}
const drawer = (page: Page) => page.locator("[data-service-part-drawer]");
async function add(page: Page, title: string) {
  await page.locator("[data-service-add]").click();
  await drawer(page).getByRole("textbox", { name: "Title" }).fill(title);
  await drawer(page).getByRole("button", { name: "Add to the service" }).click();
  await expect(drawer(page)).toHaveCount(0);
}
const open = (page: Page, index: number) => page.locator("[data-service-part]").nth(index).getByRole("button").first().click();
const back = (page: Page) => page.locator("header").getByRole("link", { name: "Back" }).click();

test("leaving right after a change, or after a failed save, asks first", async ({ page }) => {
  test.setTimeout(300_000);
  const service = await start(page, ["First"]);
  await add(page, "Just typed");
  await back(page);
  const ask = page.getByRole("alertdialog", { name: "Leave without saving?" });
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Stay" }).click();
  await expect.poll(service.names).toEqual(["First", "Just typed"]);
  await page.route(`**${service.api}`, (route) => route.request().method() === "PUT" ? route.fulfill({ status: 503, json: { error: "Not now." } }) : route.continue());
  await add(page, "Not stored");
  await expect(page.getByRole("alert").filter({ hasText: "Something went wrong" }).first()).toBeVisible();
  await back(page);
  await expect(ask).toBeVisible();
});

test("Discard discards, in a part and in Name and time", async ({ page }) => {
  test.setTimeout(300_000);
  const service = await start(page, ["First"]);
  await open(page, 0);
  await drawer(page).getByRole("textbox", { name: "Note" }).fill("Thrown away");
  await drawer(page).getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(drawer(page)).toHaveCount(0);
  await page.locator("[data-service-menu]").locator("visible=true").click();
  await page.getByRole("button", { name: "Name and time" }).click();
  const details = page.getByRole("dialog", { name: "Name and time" });
  await details.getByLabel("Name").fill("Thrown away too");
  await details.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Discard", exact: true }).click();
  await page.waitForTimeout(3000);
  const kept = await service.stored();
  expect([kept.title, kept.parts[0]!.note]).toEqual(["Sunday service", ""]);
});

test("Undo after Remove puts back that part only", async ({ page }) => {
  test.setTimeout(300_000);
  const service = await start(page, ["First", "Second"]);
  await open(page, 0);
  await drawer(page).getByRole("button", { name: "Remove", exact: true }).click();
  await add(page, "After removal");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("[data-service-part]")).toHaveCount(3);
  await expect.poll(service.names).toEqual(["First", "Second", "After removal"]);
});

test("Back then Forward shows the order as it is now", async ({ page }) => {
  test.setTimeout(300_000);
  const service = await start(page, ["First", "Second"]);
  await add(page, "Third");
  await expect.poll(service.names).toHaveLength(3);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${service.list}$`));
  await page.goForward();
  await expect(page.locator("[data-service-part]")).toHaveCount(3);
  await add(page, "Fourth");
  await expect.poll(service.names).toHaveLength(4);
});

test("Save as a saved order saves first, and says so when it cannot", async ({ page }) => {
  test.setTimeout(300_000);
  const service = await start(page, ["First"]);
  const fail = (route: import("@playwright/test").Route) => route.request().method() === "PUT" ? route.fulfill({ status: 503, json: { error: "Not now." } }) : route.continue();
  const saveOrder = async () => {
    await page.locator("[data-service-menu]").locator("visible=true").click();
    await page.getByRole("button", { name: "Save as a saved order" }).click();
    await page.getByLabel("Name of the order").fill("Usual");
    await page.getByRole("button", { name: "Save as a saved order" }).click();
  };
  const orders = async () => ((await (await page.request.get(`/api/workspaces/${service.tenant}/services`)).json()) as { orders: { parts: number }[] }).orders.map((order) => order.parts);
  await page.route(`**${service.api}`, fail);
  await add(page, "Just typed");
  await saveOrder();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Something went wrong");
  await expect(page.getByText("Order saved")).toHaveCount(0);
  expect(await orders()).toEqual([]);
  await page.unroute(`**${service.api}`, fail);
  await page.getByRole("button", { name: "Save as a saved order" }).click();
  await expect(page.getByText("Order saved")).toBeVisible();
  expect(await orders()).toEqual([2]);
});

test("Back then Forward with a drawer already open still keeps what Done says", async ({ page }) => {
  test.setTimeout(300_000);
  const service = await start(page, ["First", "Second"]);
  await add(page, "Third");
  await expect.poll(service.names).toHaveLength(3);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${service.list}$`));
  // The read the editor makes as it opens arrives late, after a part is already open.
  await page.route(`**${service.api}`, async (route) => {
    if (route.request().method() === "GET") await new Promise((done) => setTimeout(done, 4000));
    await route.continue();
  });
  const read = page.waitForResponse((response) => response.url().endsWith(service.api) && response.request().method() === "GET");
  await page.goForward();
  await open(page, 0);
  await drawer(page).getByRole("textbox", { name: "Title" }).fill("First, renamed");
  await read;
  await page.waitForTimeout(500);
  await drawer(page).getByRole("button", { name: "Done", exact: true }).click();
  await expect.poll(service.names).toEqual(["First, renamed", "Second", "Third"]);
  await expect(page.getByText("Someone else changed this service.")).toHaveCount(0);
});

test("saving by hand while a change waits to save makes one save after another", async ({ page }) => {
  test.setTimeout(300_000);
  const service = await start(page, ["First"]);
  await page.route(`**${service.api}`, async (route) => {
    if (route.request().method() === "PUT") await new Promise((done) => setTimeout(done, 3000));
    await route.continue();
  });
  await add(page, "Just typed");
  await page.locator("[data-service-menu]").locator("visible=true").click();
  await page.getByRole("button", { name: "Save as a saved order" }).click();
  await page.getByLabel("Name of the order").fill("Usual");
  await page.getByRole("button", { name: "Save as a saved order" }).click();
  await expect(page.getByText("Order saved")).toBeVisible();
  await page.waitForTimeout(5000);
  await expect(page.getByText("Someone else changed this service.")).toHaveCount(0);
  await expect.poll(service.names).toEqual(["First", "Just typed"]);
});
