import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Full screens end where their content ends: room for a bottom button is kept only when there is one (#1234 follow-up), and on a tablet a list
// that keeps the bottom bar lifts its own bottom control over it. Synthetic data only.
const ready = (page: Page) => expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true", { timeout: 180_000 });
const reserve = (page: Page) => page.locator("main [data-builder-screen]").first().evaluate((screen) => ({
  bar: [...screen.querySelectorAll("*")].some((element) => getComputedStyle(element).position === "fixed" && element.getBoundingClientRect().bottom >= innerHeight - 1 && element.getBoundingClientRect().height > 0 && element.getBoundingClientRect().height < innerHeight / 2),
  pad: Number.parseFloat(getComputedStyle(screen).paddingBottom),
}));

test.use({ actionTimeout: 60_000 });
test("full screens without a bottom button end at their content, and a tablet list keeps its control over the bar", async ({ page }) => {
  test.setTimeout(600_000);
  const folder = process.env.B1_SHOTS ?? "audit-shots";
  await mkdir(folder, { recursive: true });
  const headers = { origin };
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const base = `/workspaces/${tenant}`, api = `/api/workspaces/${tenant}`;
  const endpoint = `${api}/communities`, slug = `grace-${randomUUID().slice(0, 8)}`;
  const community = await (await page.request.post(endpoint, { headers, data: { name: "Grace Family", slug } })).json();
  const settings = await (await page.request.get(`${endpoint}/${community.id}`)).json();
  expect((await page.request.post(`${endpoint}/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  await page.goto(`${base}/crm/forms/new`);
  await ready(page);
  await page.getByRole("button", { name: /^Contact/ }).click();
  await expect(page).toHaveURL(/crm\/forms\/[0-9a-f-]{36}/, { timeout: 180_000 });
  const form = new URL(page.url()).pathname;

  for (const [name, path] of [["givers", `${base}/giving/donors`], ["pledges", `${base}/giving/pledges`], ["privacy", `${base}/crm/privacy-requests`], ["answers", `${form}/answers`], ["statement", `${base}/giving/import`], ["community", `${base}/communities/${community.id}/edit`]]) {
    await page.goto(path);
    await ready(page);
    await expect(page.locator("main [data-builder-screen]").first(), name).toBeVisible();
    await page.waitForTimeout(1500);
    const found = await reserve(page);
    // Room is kept exactly where a button is docked at the foot: none without one, and the button never covers the last row where there is one.
    if (found.bar) expect(found.pad, `${name}: room under the docked button`).toBeGreaterThanOrEqual(80);
    else expect(found.pad, `${name}: no room kept for a button that is not there`).toBeLessThanOrEqual(8);
    await page.screenshot({ caret: "initial", path: `${folder}/end-${name}-390.png` });
  }

  // The form's Preview draws its Submit button once: no dark edge of a second shape behind it.
  await page.goto(form);
  await ready(page);
  await page.getByRole("button", { name: "Preview", exact: true }).or(page.getByRole("tab", { name: "Preview", exact: true })).first().click();
  const submit = page.locator("[data-preview-tab]").getByRole("button", { name: "Submit", exact: true });
  await submit.scrollIntoViewIfNeeded();
  expect(await submit.evaluate((button) => ({ second: getComputedStyle(button, "::before").content, filled: getComputedStyle(button).backgroundColor !== "rgba(0, 0, 0, 0)" }))).toEqual({ second: "none", filled: true });
  await page.screenshot({ caret: "initial", path: `${folder}/end-preview-390.png` });

  // A tablet keeps the bottom bar on a full-screen list, so a bottom control there lifts itself over it; on a phone that screen has no bar.
  const lift = () => page.evaluate(() => {
    const probe = document.querySelector("#main-content")!.appendChild(document.createElement("div"));
    probe.className = "sticky over-dock:bottom-[calc(var(--phone-dock-space,9.5rem)+env(safe-area-inset-bottom))]";
    const bottom = getComputedStyle(probe).bottom;
    probe.remove();
    return bottom;
  });
  await page.goto(`${base}/services`);
  await ready(page);
  expect(await lift()).not.toBe("110px");
  await page.setViewportSize({ width: 800, height: 1000 });
  await expect(page.locator("[data-phone-dock]")).toBeVisible();
  await expect.poll(lift).toBe("110px");
});
