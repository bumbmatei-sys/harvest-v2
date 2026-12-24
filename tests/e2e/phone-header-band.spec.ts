import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Every phone screen has one header band (title, tabs, search) and then one sheet (founder, 23 Dec 2026: "there are again 2 headers").
// The left gutter is read pixel by pixel from the top: once the header colour ends, it may not come back.
async function bandPieces(page: Page) {
  const shot = await page.screenshot({ animations: "disabled", clip: { x: 4, y: 0, width: 1, height: 420 }, scale: "css" });
  const { data, info } = await sharp(shot).raw().toBuffer({ resolveWithObject: true });
  const colour = (y: number) => Array.from(data.subarray(y * info.channels, y * info.channels + 3));
  const header = colour(2), same = (y: number) => colour(y).every((value, index) => Math.abs(value - header[index]) <= 2);
  const runs: { header: boolean; from: number; size: number }[] = [];
  for (let y = 0; y < info.height; y++) {
    const last = runs.at(-1);
    if (last && last.header === same(y)) last.size++; else runs.push({ header: same(y), from: y, size: 1 });
  }
  // Borders and anti-aliasing (under 4px) are not pieces.
  return runs.filter((run) => run.header && run.size >= 4).map((run) => `${run.from}-${run.from + run.size}`);
}

test("phone: one header band on every main screen, light and dark", async ({ page }) => {
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `band-${randomUUID()}@example.invalid`);
  expect((await page.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: `Grace Church ${randomUUID().slice(0, 6)}`, audience: "church" } })).json()).tenantId as string;
  const personal = ["welcome", "connect", "communities", "learning", "resources", "saved", "calendar", "events", "churches", "ministers", "notes", "prayer", "serving", "activity"].map((path) => `/account/${path}`);
  const ministry = ["home", "crm/people", "crm/tasks", "crm/forms", "communities", "campaigns", "events", "files", "docs", "content", "giving/gifts", "giving/ways-to-give", "giving/fundraising", "courses", "products", "crm/reports", "site", "volunteers"].map((path) => `/workspaces/${tenant}/${path}`);
  const broken: string[] = [];
  for (const path of [...personal, "/discover", "/bible", ...ministry]) {
    const response = await page.goto(path);
    expect(response?.status() ?? 200, path).toBeLessThan(400);
    await expect(page.locator("h1").first()).toBeAttached();
    await page.waitForTimeout(1_000);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, scheme);
      const pieces = await bandPieces(page);
      if (pieces.length > 1) {
        broken.push(`${path.replace(tenant, "{ministry}")} ${scheme}: ${pieces.join(", ")}`);
        await page.screenshot({ path: `audit-shots/band/${path.replaceAll("/", "_").replace(tenant, "m")}-${scheme}.png` });
      }
    }
  }
  expect(broken).toEqual([]);
});
