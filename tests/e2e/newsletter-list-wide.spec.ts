import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { seedCampaign } from "../helpers/newsletter-analytics-seed";

// The newsletter list as drawn (missing screens "tnews" and computer "news"): one card of rows from 768px, the search and chips beside each other; phones keep their rows.
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
test.use({ reducedMotion: "reduce" });
test("the newsletter list on a phone, a tablet and a computer, light and dark", async ({ page }) => {
  test.setTimeout(300_000);
  mkdirSync(shots, { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const client = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await client.connect();
  try {
    const owner = (await client.query("select user_id from workspace_members where tenant_id=$1 and role_id='owner'", [tenant])).rows[0].user_id as string;
    for (const [name, state] of [["Sunday recap", "draft"], ["Winter clothes drive", "sent"], ["Welcome to the new small groups", "sent"]] as const)
      await seedCampaign(client, { tenant, user: owner, name, state, days: state === "sent" ? [{ day: new Date().toISOString().slice(0, 10), accepted: 40, delivered: 40 }] : [] });
  } finally { await client.end(); }
  for (const [width, height] of [[390, 844], [820, 1100], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`/workspaces/${tenant}/newsletter/campaigns`);
    await expect(page.locator("[data-hydrated=true]")).toBeVisible({ timeout: 60_000 });
    const rows = page.locator("[data-campaign-row]").filter({ visible: true });
    await expect(rows).toHaveCount(3);
    // Beside the search from 768px, with a chip for each state; a phone keeps All and its filter in More.
    const sent = page.getByRole("button", { name: "Sent", exact: true }).filter({ visible: true });
    // A tablet has one header, with Back and More, over the bottom bar.
    if (width === 820) {
      const header = page.locator("[data-shell-header]");
      await expect(header.locator("[data-phone-back]")).toBeVisible();
      await expect(header.locator("[data-campaigns-sort]")).toBeVisible();
      await expect(page.locator("[data-phone-dock]").filter({ visible: true }).first()).toBeVisible();
    }
    if (width === 390) await expect(sent).toHaveCount(0);
    else {
      if (width === 820) {
        const search = (await page.getByRole("searchbox").filter({ visible: true }).boundingBox())!, chip = (await sent.boundingBox())!;
        expect(Math.abs(chip.y + chip.height / 2 - (search.y + search.height / 2))).toBeLessThan(12);
      } else {
        // From 1024px search and Filters sit in the one header row (founder, point 56.2). Filters holds the sorting only: the states stay chips.
        const pageHeader = page.locator("[data-campaigns-list] [data-list-head]").filter({ visible: true });
        await expect(pageHeader.getByRole("searchbox")).toBeVisible();
        await pageHeader.getByRole("button", { name: "Filters", exact: true }).click();
        const panel = page.getByRole("dialog", { name: "Filters" });
        await expect(panel.getByRole("button", { name: "Status", exact: true })).toBeVisible();
        await expect(panel.getByRole("button", { name: "Sent", exact: true })).toHaveCount(0);
        await page.keyboard.press("Escape");
      }
      await expect(rows.filter({ hasText: "Sunday recap" }).getByRole("button", { name: "Actions for Sunday recap" })).toBeVisible();
      // The chips are on top and work: Sent leaves the two sent rows, All brings the draft back.
      await sent.click();
      await expect(rows).toHaveCount(2);
      await page.getByRole("button", { name: "All", exact: true }).filter({ visible: true }).click();
      await expect(rows).toHaveCount(3);
    }
    for (const mode of ["light", "dark"] as const) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await settleForAxe(page);
      await page.screenshot({ path: `${shots}/newsletter-list-${width}-${mode}.png` });
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.map((violation) => violation.id), `${width} ${mode}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}`).toBeLessThanOrEqual(0);
    }
  }
});
