import { expect, test } from "./helpers/test";
import type { Page } from "@playwright/test";
import { origin, signIn } from "./helpers/session";

// One look for every window: a centred title, a round close, one full-width main button, no Cancel and no browser date-and-time field. One walk over them all.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

const hydrated = async (page: Page, selector: string) => expect.poll(() => page.locator(selector).first().evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps"))), { timeout: 60_000 }).toBe(true);

async function check(page: Page, title: string) {
  const window = page.getByRole("dialog", { name: title });
  await expect(window, title).toBeVisible();
  const heading = window.getByRole("heading", { name: title }).first();
  const box = (await window.boundingBox())!, head = (await heading.boundingBox())!;
  expect(Math.abs(head.x + head.width / 2 - (box.x + box.width / 2)), `${title}: title centred`).toBeLessThanOrEqual(3);
  const main = window.locator('button[type="submit"]');
  await expect(main, `${title}: one main button`).toHaveCount(1);
  expect((await main.boundingBox())!.width, `${title}: full width`).toBeGreaterThan(box.width * 0.8);
  // Docked: the main button is on the screen without scrolling.
  await expect.poll(async () => { const at = (await main.boundingBox())!; return at.y + at.height <= page.viewportSize()!.height; }, { message: `${title}: button on screen` }).toBe(true);
  // One height for every field, and the main button waits for what is required.
  const heights = await window.locator('form [data-slot="select-trigger"], form [data-slot="input-group"], form input[data-slot="input"]:visible, form button[role="combobox"]').evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().height)).filter((height) => height > 0 && height < 60));
  expect(heights.filter((height) => height < 48), `${title}: field heights ${heights.join(" ")}`).toEqual([]);
  if (await window.locator("form input[required]:visible").evaluateAll((nodes) => nodes.some((node) => !(node as HTMLInputElement).value))) await expect(main, `${title}: waits for required fields`).toBeDisabled();
  await expect(window.getByRole("button", { name: "Cancel", exact: true }), `${title}: no Cancel`).toHaveCount(0);
  await expect(window.locator('input[type="datetime-local"], input[type="date"]'), `${title}: shared date field`).toHaveCount(0);
  // A picture of each window for review, once it has finished arriving; never committed.
  await window.evaluate((node) => Promise.all(node.getAnimations({ subtree: true }).map((animation) => animation.finished.catch(() => undefined))));
  await page.screenshot({ path: `audit-shots/windows/${title.toLowerCase().replaceAll(" ", "-")}-${page.viewportSize()!.width}.png` });
  await page.keyboard.press("Escape");
  await expect(window, `${title}: closes`).toBeHidden();
}

test("every add window has the same shape", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Window Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  const api = `/api/workspaces/${tenant}`;
  const contact = (await (await page.request.post(`${api}/contacts`, { headers: { origin }, data: { name: "Synthetic Person" } })).json()).id as string;
  const me = ((await (await page.request.get(`${api}/crm/tasks?assignee=any`)).json()) as { members: { id: string }[] }).members[0]!.id;
  expect((await page.request.post(`${api}/crm/tasks`, { headers: { origin }, data: { title: "Synthetic task", assigneeUserId: me } })).ok()).toBe(true);
  for (const [width, height] of [[1280, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    const phone = width < 1024;
    // [page, the button that opens the window, the window's title]. On a phone the header's own add is inside the create sheet, so only the computer walks these.
    const walk: [string, string, string][] = [
      ["crm/people", "Add person", "New person"],
      ["crm/companies", "Add organization", "Add an organization"],
      ["giving/gifts", "Record gift", "Record gift"],
      ["giving/ledger", "Add expense", "Add expense"],
      ["giving/recurring", "Add recurring gift", "Add a recurring gift"],
      ["volunteers", "New shift", "New shift"],
      ["giving/ways-to-give", "Add a way to give", "Add a way to give"],
      ["giving/fundraising", "New fundraising campaign", "New fundraising campaign"],
      [`crm/people/${contact}`, "Record consent", "Record consent"],
      ["newsletter/sender", "Add address", "Add address"],
    ];
    for (const [path, button, title] of walk) {
      if (phone && path !== "newsletter/sender") continue;
      await page.goto(`${root}/${path}`);
      if (title === "Record consent") {
        await hydrated(page, '[role="tab"]');
        await page.getByRole("tab", { name: "Consent history" }).click();
      }
      const open = page.getByRole("button", { name: button, exact: true }).filter({ visible: true }).first();
      await expect(open, path).toBeVisible();
      await hydrated(page, "main button");
      await open.click();
      if (title === "Add a way to give") {
        // Its first step is a choice of where to give, with no main button (founder drawings, 24 Dec 2026); the shape rules hold for the form it leads to.
        const chooser = page.getByRole("dialog", { name: title });
        await expect(chooser.locator("[data-giving-choices]"), path).toBeVisible();
        await expect(chooser.getByRole("button", { name: "Cancel", exact: true }), `${title}: no Cancel`).toHaveCount(0);
        await chooser.locator('[data-giving-choice="paypal"]').click();
        await check(page, "PayPal");
        continue;
      }
      await check(page, title);
    }
  }
  // The same two shapes on a phone: a drawer from the Create sheet.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [kind, title] of [["person", "New person"], ["gift", "Record gift"], ["expense", "Add expense"]] as const) {
    await page.goto(`${root}/home`);
    await hydrated(page, "[data-phone-create]");
    await page.locator("[data-phone-create]").filter({ visible: true }).first().click();
    await page.locator(`[data-create-kind="${kind}"]`).click();
    await check(page, title);
  }
  // Edit task and New team: opened from a row menu or the header's own add.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${root}/crm/tasks`);
  await hydrated(page, "main button");
  await page.getByRole("button", { name: "Edit Synthetic task" }).click();
  await check(page, "Edit task");
  await page.goto(`${root}/volunteers?tab=teams`);
  await hydrated(page, "main button");
  await page.getByRole("button", { name: "New team", exact: true }).filter({ visible: true }).first().click();
  await check(page, "New team");
});
