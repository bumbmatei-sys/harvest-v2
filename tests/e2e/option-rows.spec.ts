import { execFile } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { promisify } from "node:util";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Founder, 22 Dec 2026: every option row is separate chips, on phones and on desktop. Nothing draws a box around the options and no two options touch.
// Demo ministry seed and the local test database only. Screenshots go to R4_SHOTS (default audit-shots/); they are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.R4_SHOTS ?? "audit-shots";

async function seedDemo(email: string) {
  const mailbox = process.env.HARVEST_E2E_MAILBOX!;
  const [database, admin, keys] = await Promise.all(["database", "admin", "crm-keys"].map((suffix) => readFile(`${mailbox}.${suffix}`, "utf8")));
  const { stdout } = await promisify(execFile)(process.execPath, ["node_modules/tsx/dist/cli.mjs", "--import", "./scripts/server-only-node.mjs", "scripts/demo-ministry-seed.ts"], {
    env: { ...process.env, ...JSON.parse(keys), NODE_ENV: "test", HARVEST_ENV: "test", HARVEST_DEMO_SEED: "1", DATABASE_URL: database, HARVEST_DEMO_ADMIN_URL: admin, HARVEST_DEMO_OWNER_EMAIL: email },
    timeout: 240_000 });
  return JSON.parse(stdout.trim().split("\n").at(-1)!) as { tenantId: string };
}

/** Every option row on screen: what is wrong with it, or nothing. */
const joinedRows = (page: Page) => page.evaluate(() => {
  const groups = new Set(document.querySelectorAll<HTMLElement>('[data-slot="toggle-group"], [role="tablist"], [role="radiogroup"]'));
  for (const chip of document.querySelectorAll<HTMLElement>("[data-chip]")) if (chip.parentElement) groups.add(chip.parentElement.tagName === "LI" ? chip.parentElement.parentElement! : chip.parentElement);
  const found: string[] = [];
  let checked = 0;
  for (const group of groups) {
    // Drawn as one joined switch (founder's Volunteers drawings "tvol" and "vol", docs/design/reference/missing-screens), so not a row of chips.
    if (group.getAttribute("aria-label") === "Volunteer views") continue;
    const options = [...group.querySelectorAll<HTMLElement>('button, a, [role="tab"], [role="radio"]')].map((node) => node.getBoundingClientRect()).filter((box) => box.width > 0 && box.height > 0);
    if (options.length < 2) continue;
    checked += 1;
    const name = `${group.getAttribute("aria-label") ?? group.getAttribute("data-slot") ?? group.tagName}`;
    const style = getComputedStyle(group);
    if (style.backgroundColor !== "rgba(0, 0, 0, 0)") found.push(`${name}: a ${style.backgroundColor} track`);
    if (style.borderTopWidth !== "0px" && style.borderLeftWidth !== "0px") found.push(`${name}: a border around the row`);
    for (let i = 1; i < options.length; i += 1) {
      const a = options[i - 1], b = options[i];
      if (Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom) < 1.5) found.push(`${name}: options ${i - 1} and ${i} touch`);
    }
  }
  return { found, checked };
});

test("Option rows are separate chips on phones and desktop", async ({ page }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const email = await signIn(page);
  const { tenantId } = await seedDemo(email);
  const root = `/workspaces/${tenantId}`;
  let checked = 0;
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [name, path] of [["people", "/crm/people"], ["home", "/home"], ["events", "/events"], ["volunteers", "/volunteers"], ["reports", "/crm/reports"],
      ["newsletter", "/newsletter/analytics"], ["planner", "/social/planner"], ["auto-dm", "/social/auto-dm"], ["inbox", "/social/inbox"], ["compose", "/social/publish"], ["forms", "/crm/forms"]] as const) {
      await page.goto(`${root}${path}`);
      await expect(page.locator("main")).toBeVisible();
      await page.waitForLoadState("load");
      await expect(page.locator("main [aria-busy=true], main [data-slot=skeleton]")).toHaveCount(0);
      const result = await joinedRows(page);
      expect.soft(result.found, `${name} ${width}`).toEqual([]);
      checked += result.checked;
      for (const mode of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
        await page.evaluate((value) => { const html = document.documentElement; html.dataset.theme = value; html.classList.toggle("dark", value === "dark"); }, mode);
        await settleForAxe(page);
        const axe = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
        expect.soft(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(" "))), `${name} ${width} ${mode} contrast`).toEqual([]);
        await page.screenshot({ path: `${dir}/rows-${name}-${width}-${mode}.png` });
      }
    }
  }
  // Discover (both apps) and the personal app's own pages, on desktop (founder, 22 Dec 2026).
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [name, path] of [["ministry-discover", `${root}/discover`], ["discover", "/discover"], ["saved", "/account/saved"], ["notifications", "/account/notifications"],
      ["churches", "/churches"], ["library", "/library"], ["bible", "/bible"], ["communities", `${root}/communities`], ["products", `${root}/products`], ["courses", `${root}/courses`]] as const) {
      await page.goto(path);
      await page.waitForLoadState("load");
      await expect(page.locator("[aria-busy=true], [data-slot=skeleton]")).toHaveCount(0);
      const result = await joinedRows(page);
      expect.soft(result.found, `${name} ${width}`).toEqual([]);
      await page.screenshot({ path: `${dir}/rows-${name}-${width}.png` });
    }
  }
  // Without this, a changed selector would pass on screens with nothing to check.
  expect(checked).toBeGreaterThan(8);
});
