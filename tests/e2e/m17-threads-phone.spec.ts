import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Locator, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { settleForAxe } from "./helpers/settle";

// Harvest Mobile M17 (founder approval 11 Dec 2026): threads in the phone composer (Eden 12, 05, 06) and the chip dot for a platform with its own text.
// The provider publishes threads on X, Threads and Bluesky only; other platforms post the first post. Real Publish routes with the non-production fake
// provider; synthetic data and the local test database only. Desktop 1440 keeps its composer.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", deviceScaleFactor: 2 });
const shots = process.env.M17T_SHOTS ?? "docs/screenshots/m17-threads";
const releaseAfter = releaseSocialConnectionsAfterEach();

async function tapTargets(scope: Locator, name: string) {
  for (const item of await scope.locator('button:not([role="switch"]), a[href], input:not([type="file"]), select').all()) {
    if (!(await item.isVisible())) continue;
    const box = await item.boundingBox();
    if (box) expect(box.height, `${name}: ${await item.getAttribute("aria-label") ?? await item.innerText().catch(() => "")}`).toBeGreaterThanOrEqual(43.5);
  }
}
async function audit(page: Page, name: string) {
  const composer = page.getByTestId("phone-composer");
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, scheme);
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
        `${name} ${width} ${scheme}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${scheme} scroll`).toBe(true);
      expect(await page.getByTestId("phone-body").evaluate((node) => node.scrollWidth <= node.clientWidth + 1), `${name} ${width} ${scheme} body scroll`).toBe(true);
      await tapTargets(composer.getByTestId("phone-body"), `${name} ${width} ${scheme}`);
      await tapTargets(page.getByTestId("phone-toolbar"), `${name} toolbar ${width} ${scheme}`);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, animations: "disabled" });
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
  await page.setViewportSize({ width: 390, height: 844 });
}

test("phone composer threads: add, write, reorder and remove posts; own thread per platform with the chip dot; saved and scheduled as one thread", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  const api = `/api/workspaces/${tenant}/social`;
  for (const platform of ["facebook", "twitter", "threads"])
    expect((await page.request.post(`${api}/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: `test-${platform}` } })).status()).toBe(201);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/social/compose`);
  const composer = page.getByTestId("phone-composer"), toolbar = page.getByTestId("phone-toolbar");
  const chip = (platform: string) => composer.locator(`[data-testid="phone-chip"][data-chip="${platform}"]`);
  const parts = composer.getByTestId("phone-thread-part");
  await expect(composer).toBeVisible();
  // No thread platform chosen yet: no "Add to thread".
  await expect(toolbar.getByRole("button", { name: "Add to thread" })).toHaveCount(0);
  await page.getByTestId("phone-author").click();
  const sheet = page.getByTestId("phone-account-sheet");
  for (const platform of ["facebook", "twitter", "threads"]) await sheet.locator(`[data-testid="phone-account-row"][data-platform="${platform}"]`).click();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toBeHidden();

  // ---- Shared tab: the toolbar's "Add to thread" turns the post into 1/2, 2/2 (Eden 12) -------------------------------------
  await composer.getByRole("textbox", { name: "Post text" }).fill("Advent starts Sunday.");
  const add = toolbar.getByRole("button", { name: "Add to thread" });
  await expect(add).toBeVisible();
  expect(Math.round((await add.boundingBox())!.width)).toBe(44);
  await add.click();
  await expect(parts).toHaveCount(2);
  await expect(parts.nth(0)).toContainText("1/2");
  await expect(parts.nth(1)).toContainText("2/2");
  await expect(parts.nth(1).getByRole("textbox")).toHaveAttribute("placeholder", "Add to the thread...");
  await expect(parts.nth(1).getByRole("textbox")).toBeFocused();
  await parts.nth(1).getByRole("textbox").fill("Week one: hope.");
  await composer.getByTestId("phone-thread-add").click();
  await expect(parts).toHaveCount(3);
  await parts.nth(2).getByRole("textbox").fill("Week two: peace.");
  // Each post counts on its own against the strictest thread platform (X, 280); the footer follows the focused post.
  await expect(parts.nth(2).getByTestId("phone-thread-count")).toHaveText("16/280");
  await expect(page.getByTestId("phone-counter")).toHaveText("3 · 16/280");
  await expect(composer.getByTestId("phone-thread-first-only")).toHaveText("Facebook: first post only");
  // The dictation button stays at the right of the first post (Eden 12).
  await audit(page, "shared-thread");

  // Reorder from the keyboard on the drag handle: post 3 moves up one place.
  // Wait for each step of the keyboard drag rather than a fixed pause: picked up, then post 2 making room (it moves down only once the
  // drag is over it; the dragged post moves first, so its own transform is not enough), then the drop.
  const handle = composer.getByRole("button", { name: "Move 3/3", exact: true });
  await handle.focus();
  await page.keyboard.press("Space");
  await expect(handle).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowUp");
  await expect(parts.nth(1)).toHaveAttribute("style", /translate3d\(0px, [1-9]/);
  await page.keyboard.press("Space");
  await expect(parts.nth(1).getByRole("textbox")).toHaveValue("Week two: peace.");
  await expect(parts.nth(2).getByRole("textbox")).toHaveValue("Week one: hope.");
  // Remove a post: the rest renumber.
  await composer.getByRole("button", { name: "Remove 3/3", exact: true }).click();
  await expect(parts).toHaveCount(2);
  await expect(parts.nth(1)).toContainText("2/2");
  await expect(parts.nth(1).getByRole("textbox")).toHaveValue("Week two: peace.");

  // ---- Platform tabs (Eden 05, 06): synced shows the shared thread; "Add to thread" gives X its own thread and its chip the dot ---------
  await chip("twitter").click();
  await expect(composer.getByTestId("phone-thread-label")).toHaveText("Post 1 of 2 · X");
  await expect(composer.getByTestId("phone-synced-part")).toHaveCount(1);
  await expect(chip("twitter")).not.toHaveAttribute("data-own", "true");
  await composer.getByTestId("phone-thread-add").click();
  await expect(parts).toHaveCount(3);
  await expect(parts.nth(0)).toContainText("Post 1 of 3 · X");
  await expect(parts.nth(0).getByRole("textbox")).toHaveValue("Advent starts Sunday.");
  await parts.nth(2).getByRole("textbox").fill("Week three: joy. #Advent");
  await expect(page.getByTestId("phone-sync-line")).toContainText("Own text — edits stay on X");
  await expect(chip("twitter")).toHaveAttribute("data-own", "true");
  await expect(chip("twitter").getByTestId("own-text-dot")).toBeVisible();
  await expect(chip("threads")).not.toHaveAttribute("data-own", "true");
  await expect(chip("facebook")).not.toHaveAttribute("data-own", "true");
  await audit(page, "platform-thread");
  // A platform without threads offers none.
  await chip("facebook").click();
  await expect(composer.getByTestId("phone-thread-add")).toHaveCount(0);
  await expect(composer.getByTestId("phone-thread-label")).toHaveCount(0);
  await chip("shared").click();
  await expect(parts).toHaveCount(2);

  // ---- Saved and scheduled through the existing path: the shared thread for Threads, X's own thread for X, the first post for Facebook ---------
  const saved = page.waitForResponse((response) => /\/social\/drafts(\/[^/]+)?$/.test(new URL(response.url()).pathname) && ["POST", "PATCH"].includes(response.request().method()) && response.ok());
  await composer.getByRole("button", { name: "Save draft" }).click();
  const draft = (await (await saved).json()).draft as { id: string; version: number; document: { thread?: string[]; variants: Record<string, { thread?: string[] }> } };
  expect(draft.document.thread).toEqual(["Week two: peace."]);
  expect(draft.document.variants.twitter.thread).toEqual(["Week two: peace.", "Week three: joy. #Advent"]);
  const at = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const scheduled = await page.request.patch(`${api}/drafts/${draft.id}`, { headers: { origin }, data: { action: "schedule", version: draft.version, target: { kind: "time", scheduledFor: at, timezone: "UTC" } } });
  expect(scheduled.status()).toBe(200);
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  const rows = (await admin.query("select c.platform, p.content, p.delivery->'thread' as thread from social_posts p join social_connections c on c.id = p.connection_id where p.draft_id = $1", [draft.id])).rows;
  await admin.end();
  expect(Object.fromEntries(rows.map((row) => [row.platform, [row.content, row.thread]]))).toEqual({
    twitter: ["Advent starts Sunday.", ["Week two: peace.", "Week three: joy. #Advent"]], threads: ["Advent starts Sunday.", ["Week two: peace."]], facebook: ["Advent starts Sunday.", null],
  });

  // Desktop 1440 keeps its composer: no phone composer, no thread editor.
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/workspaces/${tenant}/social/compose`);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.getByTestId("phone-composer")).toHaveCount(0);
  await expect(page.getByTestId("phone-thread")).toHaveCount(0);
  await page.screenshot({ path: `${shots}/desktop-1440.png`, animations: "disabled" });
  expect(errors).toEqual([]);
});
