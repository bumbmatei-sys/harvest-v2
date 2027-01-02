import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The page's tabs are edited among its blocks: rename, hide and reorder in place, add to a tab, and move between tabs. Synthetic data only.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const expect = check.configure({ timeout: 30_000 });
const evidence = process.env.HARVEST_E2E_SHOTS ?? "test-results/link-in-bio-tabs";

async function shot(page: Page, name: string) {
  for (const width of [360, 390, 430]) for (const scheme of ["light", "dark"] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, scheme);
    await settleForAxe(page);
    if (width === 390) {
      const found = await new AxeBuilder({ page }).disableRules(["target-size"]).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect(found.violations.map((v) => `${name}/${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `${evidence}/${name}-${width}-${scheme}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });
}

test("a phone edits the page's tabs among its blocks", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(evidence, { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic River Church", audience: "church" } })).json()).tenantId as string;
  const endpoint = `/api/workspaces/${tenant}/link-in-bio`;
  const draft = async () => (await (await page.request.get(endpoint)).json()).draft as { tabs: { id: string; label: string; hidden: boolean }[]; blocks: { id: string; type: string; tab: string; label?: string }[] };
  const version = async () => (await (await page.request.get(endpoint)).json()).version as number;
  const before = await version();
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const builder = page.locator("[data-builder-screen]"), drawer = page.locator("[data-builder-drawer]");
  const group = (id: string) => builder.locator(`[data-builder-group="${id}"]`), rows = (id: string) => group(id).locator("[data-builder-block]");
  await expect(group("home")).toBeVisible();
  await expect(group("partnership")).toBeVisible();
  // Opening the page writes nothing.
  await page.waitForTimeout(2500);
  expect(await version()).toBe(before);

  // Add to a tab from its own button.
  const add = async (tab: string, name: string, label: string) => {
    await group(tab).getByRole("button", { name: `Add block to ${name}` }).click();
    await page.locator('[data-builder-tile="link"]').click();
    await drawer.getByLabel("Label", { exact: true }).fill(label);
    await drawer.getByRole("textbox", { name: "Link" }).fill(`example.org/${label.toLowerCase()}`);
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
  };
  await add("home", "Home", "First");
  await add("home", "Home", "Second");
  await add("partnership", "Partnership", "Third");
  await expect(rows("home")).toHaveCount(2);
  await expect(rows("partnership")).toHaveCount(1);

  // Up within its own tab, then to the other tab from the row's menu.
  await rows("home").nth(1).getByRole("button", { name: "Actions for Second" }).click();
  await page.getByRole("button", { name: "Move up" }).click();
  await expect(rows("home").first()).toContainText("Second");
  await rows("home").first().getByRole("button", { name: "Actions for Second" }).click();
  await page.getByRole("button", { name: "Move to Partnership" }).click();
  await expect(rows("home")).toHaveCount(1);
  await expect(rows("partnership")).toHaveText([/Third/, /Second/]);

  // Drag by keyboard within the tab.
  const handle = rows("partnership").nth(1).getByRole("button", { name: "Drag Second" });
  await handle.focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(200);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(200);
  await page.keyboard.press("Space");
  await expect(rows("partnership")).toHaveText([/Second/, /Third/]);

  // A finger drag onto the other tab: the block stays in hand and the tab it would go to is marked, also over its rows.
  const grip = await rows("partnership").first().getByRole("button", { name: "Drag Second" }).boundingBox(), onto = await rows("home").first().boundingBox();
  await page.mouse.move(grip!.x + grip!.width / 2, grip!.y + grip!.height / 2);
  await page.mouse.down();
  await page.mouse.move(onto!.x + 60, onto!.y + onto!.height / 2, { steps: 20 });
  await expect(builder.locator("[data-builder-carried]")).toContainText("Second");
  await expect(group("home")).toHaveAttribute("data-drop", "true");
  const carried = (await builder.locator("[data-builder-carried]").boundingBox())!;
  expect(Math.abs(carried.y + carried.height / 2 - (onto!.y + onto!.height / 2))).toBeLessThan(40);
  await page.screenshot({ path: `${evidence}/0-dragging-390-light.png` });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(builder.locator("[data-builder-carried]")).toHaveCount(0);
  await expect(rows("partnership")).toHaveText([/Second/, /Third/]);
  // The drag library swallows a click for a moment after a drag, so the next one waits.
  await page.waitForTimeout(200);

  // Rename in place, add a tab, move it up, fold and hide one.
  await group("partnership").getByRole("button", { name: "Rename Partnership" }).click();
  await builder.getByLabel("Name of tab 2").fill("Give");
  await builder.getByRole("button", { name: "Done", exact: true }).click();
  await expect(group("partnership")).toContainText("Give");
  await builder.getByRole("button", { name: "Add tab" }).click();
  await expect(builder.locator("[data-builder-group]")).toHaveCount(3);
  // A new tab asks for its name at once, and says it needs one until then: it is saved only with a name.
  await expect(builder.getByLabel("Name of tab 3")).toBeFocused();
  await expect(builder.locator("[data-builder-group]").nth(2)).toContainText("Needs");
  await builder.getByLabel("Name of tab 3").fill("News");
  await builder.getByRole("button", { name: "Done", exact: true }).click();
  await group("home").getByRole("button", { name: /^Home/ }).click();
  await expect(rows("home")).toHaveCount(0);
  await group("home").getByRole("button", { name: /^Home/ }).click();
  await group("partnership").getByRole("button", { name: "Actions for Give" }).click();
  await page.getByRole("button", { name: "Hide Give" }).click();
  await expect(group("partnership")).toHaveAttribute("data-hidden", "true");
  await group("partnership").getByRole("button", { name: "Actions for Give" }).click();
  await page.getByRole("button", { name: "Move Give up" }).click();
  await expect(builder.locator("[data-builder-group]").first()).toHaveAttribute("data-builder-group", "partnership");

  // The same after saving and reloading.
  await expect.poll(async () => (await draft()).tabs.map((tab) => [tab.label, tab.hidden]), { timeout: 30_000 }).toEqual([["Give", true], ["", false], ["News", false]]);
  await expect.poll(async () => (await draft()).blocks.filter((block) => block.tab === "partnership").map((block) => block.label)).toEqual(["Second", "Third"]);
  await page.reload();
  await expect(rows("partnership")).toHaveText([/Second/, /Third/]);
  await expect(rows("home")).toHaveText([/First/]);
  await shot(page, "1-tabs");
  await rows("home").first().getByRole("button", { name: "Actions for First" }).click();
  await shot(page, "2-move-menu");
  await page.keyboard.press("Escape");

  // Removing a tab keeps its blocks, and Undo brings it back.
  await group("partnership").getByRole("button", { name: "Actions for Give" }).click();
  await page.getByRole("button", { name: "Remove Give" }).click();
  await expect(rows("home")).toHaveCount(3);
  // What is changed after the removal is not undone with it.
  await rows("home").filter({ hasText: "First" }).locator("[data-builder-open]").click();
  await drawer.getByLabel("Label", { exact: true }).fill("First, renamed");
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(rows("home")).toHaveText([/First, renamed/]);
  await expect(rows("partnership")).toHaveCount(2);
});

test("a computer has the same builder beside the live preview, with no steps", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(evidence, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, `bio-desk-${Date.now()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Lake Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const builder = page.locator("[data-builder-panel-screen]"), preview = page.locator("[data-bio-preview]");
  await expect(builder).toBeVisible();
  await expect(preview).toBeVisible();
  await expect(page.getByRole("button", { name: /^Links and blocks/ })).toHaveCount(0);
  await builder.locator('[data-builder-group="home"]').getByRole("button", { name: "Add block to Home" }).click();
  await page.locator('[data-builder-tile="link"]').click();
  const drawer = page.locator("[data-builder-drawer]");
  await drawer.getByLabel("Label", { exact: true }).fill("Visit us");
  await drawer.getByRole("textbox", { name: "Link" }).fill("example.org/visit");
  await expect(preview).toContainText("Visit us");
  await shot2(page, "3-computer-drawer");
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(page.locator("[data-bio-saved]")).toHaveText("Saved");
  await shot2(page, "4-computer");
  // Publish opens the same checks as on a phone.
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.locator("[data-builder-publish-drawer]")).toBeVisible();
  await shot2(page, "5-computer-publish");
});

async function shot2(page: Page, name: string) {
  for (const width of [1024, 1440]) for (const scheme of ["light", "dark"] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, scheme);
    await settleForAxe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `${evidence}/${name}-${width}-${scheme}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });
}
