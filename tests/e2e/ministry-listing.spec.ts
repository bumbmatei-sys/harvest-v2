import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./helpers/test";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { smallTouchTargets } from "./helpers/touch-targets";

// The Directory listing of a ministry that is not a church: nothing is filled in for it, each place is confirmed by name, and what becomes public is shown before sending.
const shots = process.env.LISTING_SHOTS ?? "audit-shots/ministry-listing";
test.use({ reducedMotion: "reduce" });

test("a missionary lists with no place, then confirms one place, and sees what becomes public", async ({ page }) => {
  test.setTimeout(420_000);
  mkdirSync(shots, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `listing-${randomUUID()}@example.invalid`);
  const headers = { origin };
  const name = `Harbour Mission ${randomUUID().slice(0, 6)}`;
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name, audience: "evangelist_missionary" } })).json()).tenantId as string;
  const saved = await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: true,
    fields: { name: { value: name, visibility: "public" }, description: { value: "Synthetic work among sailors.", visibility: "public" } },
    locations: [{ name: "Meeting hall", address1: "9 Hidden Lane", city: "Valletta", region: "Malta", country: "MT", serviceTimes: [], services: [], primary: true, visibility: "public", latitude: 35.8995, longitude: 14.5128 }] } });
  expect(saved.ok(), await saved.text()).toBe(true);

  await page.goto(`/workspaces/${tenant}/pages`);
  await page.locator('[data-website-row="directory"]').click();
  const screen = page.locator('[data-settings-screen="ministry/listing"]');
  await expect(screen).toBeVisible({ timeout: 60_000 });
  await expect(screen.getByLabel("City")).toHaveValue("");
  const place = screen.getByRole("switch", { name: "Show Meeting hall in the Directory" });
  await expect(place).not.toBeChecked();
  const placeRow = screen.locator("[data-listing-place]").filter({ hasText: "Meeting hall" });
  await expect(placeRow).toContainText("Not shown in the Directory");
  const preview = screen.locator("[data-listing-preview]");
  await expect(preview).toContainText("No place on the map");
  await expect(preview).toContainText("No city, region or country");
  await expect(preview).toContainText("Synthetic work among sailors.");
  await expect(preview).not.toContainText("Hidden Lane");
  await page.screenshot({ path: `${shots}/first-390.png` });
  await screen.getByLabel("How can we check it is your ministry?").selectOption("manual");
  await screen.getByRole("button", { name: "Send for review" }).click();
  await expect(screen.getByText("Waiting for review")).toBeVisible({ timeout: 30_000 });
  expect((await (await page.request.get(`/api/workspaces/${tenant}/church-directory`)).json()).public.locations).toEqual([]);
  // Nothing changed: no main button and no yearly question.
  await expect(screen.getByRole("button", { name: "Save changes" })).toHaveCount(0);
  await expect(screen.getByRole("button", { name: "Details are still correct" })).toHaveCount(0);
  await page.screenshot({ path: `${shots}/waiting-390.png` });

  await place.click();
  await expect(placeRow).toContainText("Will be shown in the Directory");
  await screen.getByLabel("City").fill("Valletta");
  await expect(preview).toContainText("Meeting hall, Valletta");
  await screen.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(async () => (await (await page.request.get(`/api/workspaces/${tenant}/church-directory`)).json()).public.locations.length, { timeout: 30_000 }).toBe(1);

  const admin = await discoverAdmin();
  await admin.q("update church_directory_entries set verified_at = now(), verified_facts = public.church_listing_facts(tenant_id) where tenant_id = $1", [tenant]);
  await admin.end();
  await page.reload();
  await expect(screen.getByText("Listed", { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(placeRow).toContainText("Shown in the Directory");
  await expect(placeRow).not.toContainText("Will be");
  for (const width of [360, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    for (const mode of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
      await page.waitForTimeout(500);
      if (width === 390) {
        expect(await smallTouchTargets(page, { scope: '[data-settings-screen="ministry/listing"]', heightOnly: true })).toEqual([]);
        expect((await new AxeBuilder({ page }).include('[data-settings-screen="ministry/listing"]').withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
      }
      await screen.locator(':scope > *').first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${shots}/listing-${width}-${mode}.png` });
      await preview.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${shots}/listing-public-${width}-${mode}.png` });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(screen.getByRole("button", { name: "Details are still correct" })).toHaveCount(0);
  // A shown place switched off is still out until saved, and leaving asks first.
  await place.click();
  await expect(placeRow).toContainText("Will be hidden once saved");
  await page.goBack();
  const question = page.getByRole("alertdialog");
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Keep editing" }).click();
  await expect(place).not.toBeChecked();
  await place.click();
  await expect(placeRow).toContainText("Shown in the Directory");
  await screen.getByRole("button", { name: "Remove listing" }).click();
  await page.screenshot({ path: `${shots}/remove-390.png` });
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove listing" }).click();
  await expect(screen.getByText("Not listed")).toBeVisible({ timeout: 30_000 });
  await expect(screen.getByLabel("City")).toHaveValue("");
});
