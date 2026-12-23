import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Public page editor (U05-02, U05-05): the Ministry details step shows the facts Settings holds and opens that form over the step; the shared Save
// bar sits above the phone's bottom tabs (13 Dec staging fix 4). Synthetic data only; screenshots go to audit-shots/.
const expect = base.configure({ timeout: 30_000 });
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", actionTimeout: 30_000, navigationTimeout: 120_000 });

async function shots(page: Page, name: string, width: number) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft((await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${width} ${mode} axe`).toEqual([]);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${mode} scrolls sideways`).toBe(true);
    await page.screenshot({ caret: "initial", path: `audit-shots/${name}-${width}-${mode}.png` });
  }
}

test("page editor: ministry details, and the Save bar above the phone dock", async ({ page }) => {
  test.setTimeout(400_000);
  await mkdir("audit-shots", { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { audience: "church", name: "Synthetic Fellowship" } })).json()).tenantId as string;
  // A public ministry name in Settings, which the page's header follows.
  const named = await page.request.put(`/api/workspaces/${tenant}/profile`, { headers: { origin }, data: { version: 0, published: false, locations: [],
    fields: { name: { value: "Synthetic Fellowship", visibility: "public" } } } });
  expect(named.ok()).toBe(true);
  const saved = await page.request.put(`/api/workspaces/${tenant}/profile`, { headers: { origin }, data: { version: (await named.json()).version, details: { denomination: "Baptist", website: "https://example.org", serviceTimes: ["Sundays 10:00"],
    email: { value: "office@example.org", showOnPublicPage: false } } } });
  expect(saved.ok()).toBe(true);

  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
  await page.getByRole("button", { name: "Ministry details" }).first().click();
  await expect(page.locator('[data-detail="denomination"]')).toContainText("Baptist");
  await expect(page.locator('[data-detail="email"]')).toContainText("Hidden");
  await expect(page.locator('[data-detail="phone"]')).toContainText("Not added");
  await shots(page, "page-details", 390);
  // On a phone the pop-up closes a level at a time: Back goes from the Ministry section to the Settings list, then to the page.
  // Closing it also reads the page again from the server (the preview shows what was just saved): let that land before the next tap.
  const leaveSettings = async () => {
    const refreshed = page.waitForResponse((response) => response.request().headers()["rsc"] === "1" && response.url().includes("/link-in-bio?") && !response.url().includes("settings="));
    await page.goBack();
    await expect(page.locator("[data-settings-dialog][data-settings-view=list]")).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await (await refreshed).finished();
  };
  // Edit opens the one form in Settings; closing it comes back to the same step.
  await page.getByRole("link", { name: "Edit details" }).click();
  await expect(page).toHaveURL(/settings=ministry/);
  await expect(page.getByRole("dialog")).toBeVisible();
  await leaveSettings();
  await expect(page.locator('[data-detail="denomination"]')).toBeVisible();

  // With unsaved page edits, Edit details opens without a warning, and the edit and the step are still there after. A phone moves between steps
  // by the numbered circles.
  const step = (name: RegExp) => page.locator("[data-editor-phone-steps]").getByRole("button", { name });
  await step(/Profile/).click();
  await page.getByLabel("Short bio (one line)").fill("Unsaved line");
  await step(/Ministry details/).click();
  await page.getByRole("link", { name: "Edit details" }).click();
  await expect(page).toHaveURL(/settings=ministry/);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await leaveSettings();
  await expect(page.locator('[data-detail="denomination"]')).toBeVisible();
  await step(/Profile/).click();
  await expect(page.getByLabel("Short bio (one line)")).toHaveValue("Unsaved line");
  await page.getByLabel("Short bio (one line)").fill("");
  await step(/Ministry details/).click();

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('[data-detail="denomination"]')).toBeVisible();
  await shots(page, "page-details", 1440);
  await page.setViewportSize({ width: 390, height: 844 });
  // The open step is in the address; start again from the page's summary.
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
  await page.locator("[data-bio-edit]").click();
  await page.getByLabel("Short bio (one line)").fill("A changed line");
  const bar = page.locator('[data-slot="sticky-save-bar"]'), dock = page.locator("[data-phone-dock]");
  await expect(bar).toBeVisible();
  if (await dock.count()) {
    const save = (await bar.boundingBox())!, tabs = (await dock.boundingBox())!;
    expect(save.y + save.height).toBeLessThanOrEqual(tabs.y + 1);
  }
  await page.screenshot({ caret: "initial", path: "audit-shots/page-save-bar-390.png" });

  // U05-03/04: the suggested sections add About and Service times, filled from the public facts.
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(bar).toHaveCount(0);
  await page.locator("[data-editor-phone-steps]").getByRole("button", { name: /Links and blocks/ }).click();
  await page.getByRole("button", { name: "Add suggested sections" }).click();
  await expect(page.locator('[data-bio-row][data-block-type="about"]')).toBeVisible();
  await expect(page.locator('[data-bio-row][data-block-type="services"]')).toBeVisible();
  await expect(page.getByRole("button", { name: "Add suggested sections" })).toHaveCount(0);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(bar).toHaveCount(0);
  // Centred, so no field sits half under the sticky step header while axe measures it.
  await page.locator("#tab-home").evaluate((element) => element.scrollIntoView({ block: "center" }));
  await shots(page, "page-blocks", 390);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator("[data-bio-preview] [data-bio-services]")).toContainText("Sundays 10:00");
  await expect(page.locator("[data-bio-preview] [data-bio-about]")).toContainText("Baptist");
  await expect(page.locator("[data-bio-preview]")).not.toContainText("office@example.org");
  await shots(page, "page-blocks", 1440);

  // U05-01 and U05-07: the header follows Settings, and Public or Unlisted is chosen in the Publish step and kept at once.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.locator("[data-bio-edit]").click();
  await expect(page.locator("[data-bio-from-profile]")).toContainText("From your ministry profile");
  await page.locator("[data-bio-from-profile]").scrollIntoViewIfNeeded();
  await shots(page, "page-profile", 390);
  await page.locator("[data-editor-phone-steps]").getByRole("button", { name: /Publish/ }).click();
  const unlisted = page.getByLabel("Unlisted: only people with the link");
  await unlisted.click();
  await expect(unlisted).toBeChecked();
  await shots(page, "page-publish", 390);
});
