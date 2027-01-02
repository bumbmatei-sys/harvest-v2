import { randomUUID } from "node:crypto";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A save the server stored but whose answer never arrived is this editor's own save, not a colleague's; a colleague's change is still shown as one.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

async function automation(page: Page) {
  await signIn(page, `lost-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/newsletter`;
  const audience = (await (await page.request.post(`${api}/audiences`, { headers: { origin }, data: { name: "Everyone" } })).json()).id as string;
  const list = (await (await page.request.post(`${api}/lists`, { headers: { origin }, data: { audienceId: audience, name: "Weekly list" } })).json()).id as string;
  const made = await page.request.post(`${api}/automations`, { headers: { origin }, data: { name: "Welcome", trigger: { type: "list", listId: list } } });
  expect(made.ok()).toBe(true);
  const id = (await made.json()).id as string;
  await page.goto(`/workspaces/${tenant}/newsletter/automations/${id}`);
  const stored = async () => await (await page.request.get(`${api}/automations/${id}`)).json() as { name: string; version: number };
  return { url: `${api}/automations/${id}`, stored, name: page.getByLabel("Automation name"), status: page.locator("[data-save-status]").first() };
}

test("a save whose answer is lost is recognized as this editor's own, and what is typed next is saved", async ({ page }) => {
  test.setTimeout(300_000);
  const { url, stored, name, status } = await automation(page);
  let lost = false;
  await page.route(`**${url}`, async (route) => {
    if (lost || route.request().method() !== "PATCH") return route.fallback();
    lost = true;
    // The server takes it; the page never hears back.
    expect((await route.fetch({ headers: { ...await route.request().allHeaders(), connection: "close" } })).ok()).toBe(true);
    await route.abort();
  });
  await name.fill("Welcome series");
  await expect(status).toHaveAttribute("data-save-status", "error");
  expect((await stored()).name).toBe("Welcome series");
  await name.fill("Welcome series for visitors");
  await expect(status).toHaveAttribute("data-save-status", "saved");
  await expect.poll(async () => (await stored()).name).toBe("Welcome series for visitors");
});

test("when the record cannot be read back, it says the save failed, not that somebody else changed it", async ({ page }) => {
  test.setTimeout(300_000);
  const { url, stored, name, status } = await automation(page);
  let lost = false, unreadable = true;
  await page.route(`**${url}`, async (route) => {
    if (route.request().method() === "GET" && unreadable) { unreadable = false; return route.abort(); }
    if (lost || route.request().method() !== "PATCH") return route.fallback();
    lost = true;
    expect((await route.fetch({ headers: { ...await route.request().allHeaders(), connection: "close" } })).ok()).toBe(true);
    await route.abort();
  });
  await name.fill("Welcome series");
  await expect(status).toHaveAttribute("data-save-status", "error");
  await name.fill("Welcome series for visitors");
  await expect.poll(() => unreadable).toBe(false);
  await expect(status).toHaveAttribute("data-save-status", "error");
  await name.fill("Welcome series for new visitors");
  await expect(status).toHaveAttribute("data-save-status", "saved");
  await expect.poll(async () => (await stored()).name).toBe("Welcome series for new visitors");
});

test("a colleague's change is still shown as a clash", async ({ page }) => {
  test.setTimeout(300_000);
  const { url, stored, name, status } = await automation(page);
  expect((await page.request.patch(url, { headers: { origin }, data: { version: (await stored()).version, name: "Changed by a colleague" } })).ok()).toBe(true);
  await name.fill("My own words");
  await expect(status).toHaveAttribute("data-save-status", "conflict");
  expect((await stored()).name).toBe("Changed by a colleague");
});
