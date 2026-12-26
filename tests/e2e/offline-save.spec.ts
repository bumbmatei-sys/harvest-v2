import { randomUUID } from "node:crypto";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A save with no internet keeps the page and the words: nothing tries to load the page again.
const expect = base.configure({ timeout: 60_000 });

test("a note added with no internet stays, and the page is not left", async ({ page, context }) => {
  test.setTimeout(400_000);
  await signIn(page, `offline-note-${randomUUID()}@example.invalid`);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const person = (await (await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers, data: { name: "Synthetic Ana Costa" } })).json()).id as string;
  await page.goto(`/workspaces/${tenant}/crm/people/${person}`);
  await page.waitForLoadState("networkidle");
  const box = page.getByRole("textbox", { name: /note/i }).filter({ visible: true }).first();
  await expect(box).toBeVisible();
  // A "Leave site?" question means the screen tried to load itself again.
  let asked = 0;
  page.on("dialog", async (dialog) => { asked++; await dialog.dismiss(); });
  await context.setOffline(true);
  await box.fill("Written with no internet");
  await page.getByRole("button", { name: /add note/i }).filter({ visible: true }).first().click();
  await expect(page.getByRole("alert").filter({ visible: true }).first()).toBeVisible();
  await page.waitForTimeout(5_000);
  expect(asked).toBe(0);
  await expect(box).toHaveValue("Written with no internet");
  await context.setOffline(false);
  await page.getByRole("button", { name: /add note/i }).filter({ visible: true }).first().click();
  await expect(box).toHaveValue("");
});

test("a shift saved with no internet keeps the window and what was typed", async ({ page, context }) => {
  test.setTimeout(400_000);
  await signIn(page, `offline-shift-${randomUUID()}@example.invalid`);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  expect((await page.request.post(`/api/workspaces/${tenant}/volunteers`, { headers, data: { action: "role", people: [], name: "Welcome team", department: null, description: "" } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/volunteers`);
  await page.waitForLoadState("networkidle");
  await page.locator("[data-volunteers-add]").click();
  const title = page.locator("#shift-title");
  await title.fill("Sunday greeting");
  let asked = 0;
  page.on("dialog", async (dialog) => { asked++; await dialog.dismiss(); });
  await context.setOffline(true);
  const save = page.getByRole("button", { name: /^save/i }).filter({ visible: true }).first();
  await save.click();
  await expect(page.getByText(/saved|internet|connect/i).filter({ visible: true }).first()).toBeVisible();
  await page.waitForTimeout(5_000);
  expect(asked).toBe(0);
  await expect(title).toHaveValue("Sunday greeting");
  await context.setOffline(false);
  await save.click();
  await expect(title).toHaveCount(0);
  await expect(page.getByText("Sunday greeting").filter({ visible: true }).first()).toBeVisible();
});
