import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { illustrationNames } from "../../src/components/illustration/illustrations";

// The illustration system (founder exception, 11 Dec 2026): the owner-only preview page at 1280 and 390, Day and Night, in the default theme and two
// others, with axe; then each empty, 404, no-access and offline screen shows its picture. Synthetic data on the local test database only.
// Screenshots go to ILLUSTRATION_SHOTS (default docs/screenshots/illustrations, which is never committed).
const shots = process.env.ILLUSTRATION_SHOTS ?? "docs/screenshots/illustrations";
const pic = (page: Page, name: string) => page.locator(`svg[data-illustration="${name}"]`);

async function theme(page: Page, brand: string, mode: "light" | "dark") {
  await page.evaluate(({ brand, mode }) => { localStorage.setItem("harvest-brand-theme", brand); localStorage.setItem("harvest-color-mode", mode); }, { brand, mode });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-brand-theme", brand);
  await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
}

async function ministry(page: Page) {
  await signIn(page);
  const created = await page.request.post("/api/workspaces", { headers: { origin }, data: { audience: "church", name: "Grace Community Church" } });
  expect(created.status()).toBe(201);
  return (await created.json()).tenantId as string;
}

test("illustration preview: every picture at every size, two widths, Day and Night, three themes, axe", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(shots, { recursive: true });
  const tenant = await ministry(page);
  await page.goto(`/workspaces/${tenant}/settings/illustrations`);
  await expect(page.getByRole("heading", { level: 1, name: "Illustrations" })).toBeVisible();
  for (const name of illustrationNames) await expect(page.locator(`[data-preview="${name}"] svg[data-illustration="${name}"]`)).toHaveCount(3);
  for (const brand of ["original", "terracotta", "indigo-mono"]) for (const mode of ["light", "dark"] as const) {
    await theme(page, brand, mode);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await settleForAxe(page);
      // Colours resolve from the theme's tokens, never fall back to the default black.
      // Every coloured shape gets its colour from a theme token: a token that is missing would fall back to black.
      const paints = await pic(page, "emptyList").first().evaluate((svg) => [...svg.querySelectorAll("rect[fill], circle[fill], path[fill]")].filter((shape) => shape.getAttribute("fill") !== "none").map((shape) => getComputedStyle(shape).fill));
      expect(paints.length).toBeGreaterThan(3);
      for (const paint of paints) { expect(paint).not.toBe("none"); expect(paint).not.toBe("rgb(0, 0, 0)"); }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await page.screenshot({ path: `${shots}/preview-${brand}-${mode}-${width}.png`, fullPage: true, animations: "disabled" });
    }
  }
});

test("empty, 404, no-access and offline screens show their pictures", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await mkdir(shots, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  const tenant = await ministry(page);
  const screens: [string, string, string][] = [
    [`/workspaces/${tenant}/crm/people`, "emptyPeople", "empty-people"],
    [`/workspaces/${tenant}/events`, "emptyEvents", "empty-events"],
    [`/workspaces/${tenant}/newsletter/campaigns`, "emptyList", "empty-newsletter"],
    [`/workspaces/${tenant}/crm/forms/new`, "coverPrayerRequest", "forms-covers"],
    [`/c/not-a-real-code`, "notFound", "not-found"],
    [`/workspaces/00000000-0000-4000-8000-000000000000/settings/illustrations`, "noAccess", "no-access"],
  ];
  for (const [path, name, file] of screens) {
    await page.goto(path);
    await expect(pic(page, name).first(), path).toBeVisible();
    await page.screenshot({ path: `${shots}/${file}.png`, fullPage: true, animations: "disabled" });
  }
  // The newsletter picker keeps the real email thumbnails and adds the covers beside the names.
  await page.goto(`/workspaces/${tenant}/newsletter/campaigns`);
  await expect(page.locator("[data-template-picker] [data-template=\"event-invite\"]").locator('svg[data-illustration="coverEventInvite"]')).toBeVisible();
  // A member who is not an owner or admin gets the no-access state on the preview page.
  const memberContext = await browser.newContext({ baseURL: test.info().project.use.baseURL }), member = await memberContext.newPage();
  await signIn(member);
  await member.goto(`/workspaces/${tenant}/settings/illustrations`);
  await expect(pic(member, "noAccess")).toBeVisible();
  await memberContext.close();
  // The PWA offline fallback is static markup built from the same component and tokens.
  await page.goto("/offline.html");
  await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
  await expect(pic(page, "offline")).toBeVisible();
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({ path: `${shots}/offline.png`, fullPage: true, animations: "disabled" });
});
