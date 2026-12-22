import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect as check, test, type Browser, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { blankMinisterProfile } from "../../src/lib/minister-profile";

// U06 step 5: the ministers directory for a person and for a verified church. Screenshots at 390 and 1440 px go to audit-shots/.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
const headers = { origin };

async function audit(page: Page, name: string, scheme: string) {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme} ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} ${width} horizontal scroll`).toBe(true);
    mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, animations: "disabled" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

/** A synthetic person who lists themselves. */
async function minister(browser: Browser, displayName: string, visibility: "public" | "churches") {
  const context = await browser.newContext({ baseURL: origin });
  const page = await context.newPage();
  await signIn(page, `md-${randomUUID()}@example.invalid`);
  const body = { ...blankMinisterProfile(displayName), visibility, adult: true, roles: ["teacher"], skills: ["Youth work"], languages: ["ro"], country: "RO", about: "I teach and help with young people." };
  const saved = await page.request.put("/api/account/minister-profile", { headers, data: body });
  expect(saved.ok(), await saved.text()).toBe(true);
  await context.close();
}

/** A verified, listed church owned by a new person; returns that owner's page. */
async function church(browser: Browser) {
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  await signIn(page, `md-${randomUUID()}@example.invalid`);
  const name = `Grace Chapel ${randomUUID().slice(0, 4)}`;
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name, audience: "church" } })).json()).tenantId as string;
  const saved = await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: true, fields: { name: { value: name, visibility: "public" } },
    locations: [{ name: "Hall", address1: "1 Example Road", city: "Exampleton", country: "Testland", primary: true, visibility: "public" }] } });
  expect(saved.ok(), await saved.text()).toBe(true);
  expect((await page.request.put(`/api/workspaces/${tenant}/church-directory`, { headers, data: { optedIn: true } })).ok()).toBe(true);
  const admin = await discoverAdmin();
  try { await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]); } finally { await admin.end(); }
  return { context, page, tenant };
}

for (const scheme of ["light", "dark"] as const) {
  test(`a person sees public ministers only; a verified church also sees "churches only" and keeps a shortlist, ${scheme}`, async ({ page, browser }) => {
    // Four sign-ins and first-time page compiles on a fresh dev server.
    test.setTimeout(240_000);
    await page.emulateMedia({ colorScheme: scheme });
    const tag = randomUUID().slice(0, 6), open = `Ana Public ${tag}`, closed = `Ben Churches ${tag}`;
    await minister(browser, open, "public");
    await minister(browser, closed, "churches");

    await signIn(page, `md-${randomUUID()}@example.invalid`);
    await page.goto("/account/ministers");
    const directory = page.locator("[data-minister-directory]"), search = directory.getByRole("searchbox", { name: /Search/ });
    await search.fill(tag);
    await expect(directory.getByRole("button", { name: new RegExp(open) })).toBeVisible();
    await expect(directory.getByRole("button", { name: new RegExp(closed) })).toHaveCount(0);
    await audit(page, "ministers-person", scheme);
    await directory.getByRole("button", { name: new RegExp(open) }).click();
    const detail = page.locator("[data-minister-detail]");
    await expect(detail).toContainText("I teach and help with young people.");
    await expect(detail.getByRole("button", { name: "Shortlist" })).toHaveCount(0);
    await audit(page, "ministers-profile", scheme);
    await detail.getByRole("button", { name: "Report" }).click();
    const report = page.locator("[data-minister-report]");
    await report.getByRole("button", { name: "Send" }).click();
    await expect(report).toHaveCount(0);

    const owner = await church(browser);
    await owner.page.emulateMedia({ colorScheme: scheme });
    await owner.page.goto(`/workspaces/${owner.tenant}/ministers`);
    const list = owner.page.locator("[data-minister-directory]");
    await list.getByRole("searchbox", { name: /Search/ }).fill(tag);
    await expect(list.getByRole("button", { name: new RegExp(open) })).toBeVisible();
    await list.getByRole("button", { name: new RegExp(closed) }).click();
    const shortlist = owner.page.locator("[data-minister-detail]").getByRole("button", { name: "Shortlist" });
    expect((await shortlist.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await shortlist.click();
    await expect(owner.page.locator("[data-minister-detail]").getByRole("button", { name: "Shortlisted" })).toHaveAttribute("aria-pressed", "true");
    await audit(owner.page, "ministers-church", scheme);
    await owner.context.close();
  });
}
