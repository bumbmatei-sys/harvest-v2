import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Small faults found on the walks, one test each.

test("a tap on Edit details right after closing Settings still opens it", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Tap Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/link-in-bio?step=details`);
  const edit = page.getByRole("link", { name: "Edit details" }), settings = page.getByRole("dialog", { name: "Settings", exact: true });
  await edit.click();
  await expect(settings).toBeVisible();
  // Closing walks the browser's history back, which lands a moment later. The tap is made in exactly that moment.
  await page.evaluate(() => {
    const go = window.history.go.bind(window.history);
    window.history.go = (delta?: number) => {
      window.history.go = go;
      go(delta);
      [...document.querySelectorAll<HTMLAnchorElement>("[data-ministry-details] a")].find((link) => link.textContent?.includes("Edit details"))!.click();
    };
  });
  await settings.getByRole("button", { name: "Close" }).click();
  await expect(page).toHaveURL(/settings=ministry/);
  await expect(settings).toBeVisible();
  // It stays open: the history that was still on its way does not take it away again.
  await page.waitForTimeout(1000);
  await expect(settings).toBeVisible();
});

async function ministry(page: Page, name: string) {
  await signIn(page);
  return (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name, audience: "church" } })).json()).tenantId as string;
}
const project = async (page: Page, tenant: string, name: string) => ((await (await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { origin, "Idempotency-Key": randomUUID() }, data: { name, type: "custom_project" } })).json()) as { id: string }).id;

test("a project without tasks says so, adds an event in the shared window, and its list and cards switch stays put", async ({ page }) => {
  test.setTimeout(300_000);
  const tenant = await ministry(page, "Synthetic Roof Church"), id = await project(page, tenant, "Roof fund");
  await page.goto(`/workspaces/${tenant}/campaigns/${id}`);
  const summary = page.locator('[data-slot="project-summary"]').or(page.locator("main")).first();
  await expect(summary.getByText("No tasks yet").first()).toBeVisible();
  await expect(page.getByText("0 of 0 tasks completed")).toHaveCount(0);
  await page.getByRole("button", { name: "New event" }).click();
  const window = page.getByRole("dialog").filter({ visible: true }).last();
  await expect(window).toContainText("Roof fund");
  await expect(page).toHaveURL(new RegExp(`/campaigns/${id}$`));
  await page.keyboard.press("Escape");
  for (const width of [1024, 1100, 1279]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/workspaces/${tenant}/campaigns`);
    const list = page.getByRole("button", { name: "List", exact: true }).or(page.getByRole("radio", { name: "List", exact: true })).first();
    const cards = page.getByRole("button", { name: "Cards", exact: true }).or(page.getByRole("radio", { name: "Cards", exact: true })).first();
    const before = [(await list.boundingBox())!.x, (await cards.boundingBox())!.x];
    await cards.click();
    await expect.poll(async () => [(await list.boundingBox())!.x, (await cards.boundingBox())!.x]).toEqual(before);
    await list.click();
    await expect.poll(async () => [(await list.boundingBox())!.x, (await cards.boundingBox())!.x]).toEqual(before);
  }
});

test("the new-link window makes one link for two presses, and a renamed project gets its own key", async ({ page }) => {
  test.setTimeout(300_000);
  const tenant = await ministry(page, "Synthetic Link Church");
  await project(page, tenant, "Roof fund");
  const keys: string[] = [];
  let links = 0;
  // The first try at a new project loses its answer.
  await page.route("**/api/workspaces/*/campaigns", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    keys.push(route.request().headers()["idempotency-key"]);
    if (keys.length === 1) return route.abort();
    return route.continue();
  });
  await page.route("**/connect/links", async (route) => {
    if (route.request().method() === "POST") { links += 1; await new Promise((done) => setTimeout(done, 1500)); }
    return route.continue();
  });
  await page.goto(`/workspaces/${tenant}/connect/links`);
  await page.getByRole("button", { name: "New link" }).filter({ visible: true }).first().click();
  const window = page.locator('[data-quick-create="link"]');
  const make = async (name: string) => {
    await window.getByRole("combobox", { name: "Project" }).click();
    await page.getByPlaceholder("Search projects").fill(name);
    await page.getByRole("option", { name: /New project/ }).click();
    const naming = page.getByRole("dialog").filter({ visible: true }).last();
    await naming.locator("form").evaluate((form) => (form as HTMLFormElement).requestSubmit());
    return naming;
  };
  const first = await make("Spring");
  await expect(first.getByRole("alert")).toBeVisible();
  // The person thinks again and types another name in the same window.
  await first.getByRole("textbox").fill("Summer");
  await first.locator("form").evaluate((form) => (form as HTMLFormElement).requestSubmit());
  await expect.poll(() => keys.length).toBe(2);
  expect(keys[1]).not.toBe(keys[0]);
  await expect(window.getByRole("combobox", { name: "Project" })).toContainText("Summer");
  await window.getByLabel("Name", { exact: true }).fill("Front door");
  await window.locator("form").evaluate((form) => { (form as HTMLFormElement).requestSubmit(); (form as HTMLFormElement).requestSubmit(); });
  await expect(window).toHaveCount(0);
  expect(links).toBe(1);
});
