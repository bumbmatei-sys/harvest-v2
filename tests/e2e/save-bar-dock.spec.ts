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
  const builder = page.locator("[data-builder-screen]"), panel = (id: string) => page.locator(`[data-builder-panel="${id}"]`);
  const openSection = async (id: string) => { await builder.locator(`[data-builder-section="${id}"]`).click(); await expect(panel(id)).toBeVisible(); };
  const close = async () => { await page.keyboard.press("Escape"); await expect(page.locator("[data-builder-panel]")).toHaveCount(0); };
  // On a phone the pop-up closes a level at a time: Back goes from the Ministry section to the Settings list, then to the page.
  const leaveSettings = async () => {
    await page.goBack();
    await expect(page.locator("[data-settings-dialog][data-settings-view=list]")).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("dialog", { name: "Settings", exact: true })).toHaveCount(0);
    await expect(builder).toBeVisible();
  };
  await openSection("details");
  await expect(page.locator('[data-detail="denomination"]')).toContainText("Baptist");
  await expect(page.locator('[data-detail="email"]')).toContainText("Hidden");
  await expect(page.locator('[data-detail="phone"]')).toContainText("Not added");
  await shots(page, "page-details", 390);
  // Edit opens the one form in Settings; closing it comes back to the page.
  await page.getByRole("link", { name: "Edit details" }).click();
  await expect(page).toHaveURL(/settings=ministry/);
  await expect(page.getByRole("dialog").first()).toBeVisible();
  await leaveSettings();
  if (!await panel("details").count()) await openSection("details");
  await expect(page.locator('[data-detail="denomination"]')).toBeVisible();
  await close();

  // With a page edit that is not stored yet, Edit details opens without a warning, and the edit is still there after.
  await openSection("profile");
  await page.getByLabel("Short bio (one line)").fill("Unsaved line");
  await close();
  await openSection("details");
  await page.getByRole("link", { name: "Edit details" }).click();
  await expect(page).toHaveURL(/settings=ministry/);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await leaveSettings();
  if (await panel("details").count()) await close();
  await openSection("profile");
  await expect(page.getByLabel("Short bio (one line)")).toHaveValue("Unsaved line");
  await page.getByLabel("Short bio (one line)").fill("");
  await close();
  await openSection("details");

  // A wider screen has the step editor; its Ministry details step shows the same facts.
  await close();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: /^Ministry details/ }).first().click();
  await expect(page.locator('[data-detail="denomination"]')).toBeVisible();
  await shots(page, "page-details", 1440);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await expect(builder).toBeVisible();
  await openSection("profile");
  await page.getByLabel("Short bio (one line)").fill("A changed line");
  await close();
  // The builder saves by itself and has its own docked Publish: no save bar, and no bottom bar over it.
  const stored = async () => (await (await page.request.get(`/api/workspaces/${tenant}/link-in-bio`)).json()).draft as { bio: string; blocks: { type: string }[] };
  await expect.poll(async () => (await stored()).bio).toBe("A changed line");
  await expect(page.locator('[data-slot="sticky-save-bar"]')).toHaveCount(0);
  await expect(page.locator("[data-phone-dock]")).toBeHidden();
  const publish = (await page.locator("[data-builder-publish]").boundingBox())!;
  expect(publish.y + publish.height).toBeLessThanOrEqual(844);
  await page.screenshot({ caret: "initial", path: "audit-shots/page-save-bar-390.png" });

  // U05-03/04: the suggested sections add About and Service times, filled from the public facts.
  for (const name of ["Add About", "Add Service times"]) {
    await builder.getByRole("button", { name }).click();
    await page.keyboard.press("Escape");
  }
  await expect(builder.locator("[data-builder-block]")).toHaveCount(2);
  await expect(builder.getByRole("button", { name: "Add About" })).toHaveCount(0);
  await expect.poll(async () => (await stored()).blocks.map((block) => block.type)).toEqual(["about", "services"]);
  await shots(page, "page-blocks", 390);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator("[data-bio-preview] [data-bio-services]")).toContainText("Sundays 10:00");
  await expect(page.locator("[data-bio-preview] [data-bio-about]")).toContainText("Baptist");
  await expect(page.locator("[data-bio-preview]")).not.toContainText("office@example.org");
  await shots(page, "page-blocks", 1440);

  // U05-01 and U05-07: the header follows Settings, and Public or Unlisted is chosen in the Publish drawer and kept at once.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await openSection("profile");
  await expect(page.locator("[data-bio-from-profile]").first()).toContainText("From your ministry profile");
  await page.locator("[data-bio-from-profile]").first().scrollIntoViewIfNeeded();
  await shots(page, "page-profile", 390);
  await close();
  await page.locator("[data-builder-publish]").click();
  const unlisted = page.getByLabel("Unlisted: only people with the link");
  // The whole row is the choice.
  await page.getByText("Unlisted: only people with the link").click();
  await expect(unlisted).toBeChecked();
  await shots(page, "page-publish", 390);
});
