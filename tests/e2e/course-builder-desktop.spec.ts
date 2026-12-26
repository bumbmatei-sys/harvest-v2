import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The course builder on a computer, as drawn: a new course, the course, a lesson open. 1024 and 1440, light and dark. Synthetic data only.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 }, deviceScaleFactor: Number(process.env.SHOT_SCALE ?? 1) });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/course-builder-desktop";

async function look(page: Page, name: string) {
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
      await settleForAxe(page);
      const found = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
      expect.soft(found.map((v) => `${name} ${width} ${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} ${width} sideways scroll`).toBe(0);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png` });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

/** The card ends inside the window. */
async function fits(page: Page) {
  const card = page.locator("[data-preview-card]:visible"), height = page.viewportSize()!.height;
  await expect.poll(async () => { const box = await card.boundingBox(); return box ? height - (box.y + box.height) : -1; }, { message: `card at ${height}` }).toBeGreaterThanOrEqual(12);
}

test("a course is built on a computer: new, lessons, preview, undo and publish", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const response = await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" }, timeout: 120_000 });
  const tenant = (await response.json() as { tenantId: string }).tenantId;
  await page.goto(`/workspaces/${tenant}/products/new/course`, { timeout: 120_000 });
  const builder = page.locator("[data-course-builder]");
  await expect(builder).toBeVisible();
  // Untouched, it is a draft: nothing is "saved" yet, and nobody can take it.
  await expect(builder.locator("header")).not.toContainText("Saved");
  await expect(builder.locator('[data-builder-section="access"]')).toContainText("Draft");
  await look(page, "new");
  await builder.locator("#builder-title").fill("Foundations of faith");
  await builder.locator("#builder-summary").fill("Three short lessons for anyone new to church.");
  await builder.getByRole("button", { name: /Add video lesson/i }).click();
  await expect(page).toHaveURL(/products\/[0-9a-f-]{36}/, { timeout: 90_000 });
  const lesson = page.locator("[data-course-lesson]");
  await expect(lesson).toBeVisible({ timeout: 90_000 });
  // A lesson added as a video is one before any link is pasted, and the open lesson's view fits too.
  await expect(page.locator('[data-course-preview="lesson"] [data-preview-play]')).toBeVisible();
  await fits(page);
  await page.locator("[data-lesson-title]").fill("Why we gather");
  await page.getByRole("switch", { name: "Visible to learners" }).click();
  await look(page, "lesson");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await builder.locator("[data-builder-add]").click();
  await page.getByRole("menuitem", { name: /text lesson/i }).click();
  await page.locator("[data-lesson-title]").fill("Reading together");
  await page.getByRole("switch", { name: "Visible to learners" }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  const rows = builder.getByRole("list", { name: "Lessons" }).first().getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Video");
  await expect(page.locator('[data-course-preview="course"]')).toContainText("Reading together", { timeout: 60_000 });
  await builder.locator("#builder-summary").fill("Three short lessons for anyone new to church. Come as you are.");
  await page.locator("[data-course-builder] header").getByRole("button", { name: "Undo" }).click();
  await expect(builder.locator("#builder-summary")).toHaveValue("Three short lessons for anyone new to church.");
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(builder.locator("#builder-summary")).toHaveValue(/Come as you are/);
  await look(page, "course");
  // Undo with a lesson open refills the writing field: the next letter does not bring the undone text back.
  await rows.first().locator("[data-builder-open]").click();
  const writing = page.getByRole("textbox", { name: "Write the lesson" }), undo = page.locator("[data-course-builder] header").getByRole("button", { name: "Undo" });
  const stored = async () => JSON.stringify(await (await page.request.get(`/api/workspaces/${tenant}/catalog/${page.url().split("/").pop()!.split("?")[0]}`)).json());
  await writing.click();
  await page.keyboard.type("Keep this.");
  await expect.poll(stored, { timeout: 60_000 }).toContain("Keep this.");
  await page.waitForTimeout(1_200);
  await writing.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Second part.");
  await expect.poll(stored, { timeout: 60_000 }).toContain("Second part.");
  await undo.click();
  await expect(writing).not.toContainText("Second part.");
  await writing.click();
  await page.keyboard.press("End");
  await page.keyboard.type("!");
  await expect.poll(stored, { timeout: 60_000 }).toContain("Keep this.!");
  expect(await stored()).not.toContain("Second part.");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  // The learner's view fits the window, its button fully visible.
  for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
    await page.setViewportSize(size);
    await fits(page);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // Publishing needs a lesson learners can see.
  await builder.locator("[data-builder-publish]").click();
  const sheet = page.locator("[data-builder-publish-drawer]");
  await sheet.locator("[data-builder-confirm]").click();
  await expect(builder.locator("[data-builder-publish]")).toHaveText("Published", { timeout: 90_000 });
  // Publishing starts the history again: an older address could no longer be saved.
  await expect(page.locator("[data-course-builder] header").getByRole("button", { name: "Undo" })).toBeDisabled();
  // Leaving a published course with something typed and not saved asks first.
  await builder.locator("#builder-summary").fill("Typed and not saved.");
  await builder.getByRole("link", { name: "Back" }).click();
  const leave = page.getByRole("alertdialog");
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: /stay/i }).click();
  await expect(builder.locator("#builder-summary")).toHaveValue("Typed and not saved.");
  // What is typed after publishing is saved.
  await builder.locator("[data-builder-publish]").click();
  const summary = async () => (await (await page.request.get(`/api/workspaces/${tenant}/catalog/${page.url().split("/").pop()!.split("?")[0]}`)).json() as { summary: string }).summary;
  await expect.poll(summary, { timeout: 60_000 }).toBe("Typed and not saved.");
  // Who can open a published course is saved the moment it is chosen, so Undo never goes back to an older choice the server no longer holds.
  const visibility = async () => (await (await page.request.get(`/api/workspaces/${tenant}/catalog/${page.url().split("/").pop()!.split("?")[0]}`)).json() as { visibility: string }).visibility;
  await expect(builder.locator("[data-builder-publish]")).toHaveText("Published", { timeout: 60_000 });
  expect(await visibility()).toBe("hidden");
  await builder.locator('[data-builder-section="access"]').click();
  const panel = page.locator('[data-builder-panel="access"]');
  await panel.getByRole("button", { name: "Change", exact: false }).click();
  const access = page.locator("[data-access-dialog]");
  await access.locator("[data-access-choice]").click();
  await page.getByRole("option", { name: /^Public/ }).click();
  await access.getByRole("button", { name: "Done", exact: true }).click();
  await expect.poll(visibility, { timeout: 60_000 }).toBe("listed");
  await panel.getByRole("button", { name: "Back", exact: true }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator("[data-course-builder] header").getByRole("button", { name: "Undo" })).toBeDisabled();
  await expect(builder.locator("[data-builder-publish]")).toHaveText("Published");
  await builder.locator('[data-builder-section="access"]').click();
  await expect(panel.locator("[data-access-summary]")).toContainText("Public");
  expect(await visibility()).toBe("listed");
});

test("a video lesson stays one after a reload, and someone who only reads gets the same page locked", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const created = await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "course", slug: `locked-${Date.now().toString(36)}`, title: "Locked course", visibility: "unlisted",
    sections: [{ title: "", lessons: [{ title: "Watch this", published: true, videoLesson: true, body: { type: "doc", content: [{ type: "paragraph" }] } }] }] } })).json() as { id: string };
  const url = `/workspaces/${tenant}/products/${created.id}`;
  await page.goto(url, { timeout: 120_000 });
  const builder = page.locator("[data-course-builder]");
  await expect(builder.locator("[data-builder-open]").first()).toContainText("Video", { timeout: 90_000 });

  const stored = await (await page.request.get(`/api/workspaces/${tenant}/catalog/${created.id}`)).json() as { version: number };
  expect((await page.request.put(`/api/workspaces/${tenant}/catalog/${created.id}/state`, { headers: { origin }, data: { version: stored.version, state: "published" } })).status()).toBe(200);
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce" }), viewer = await context.newPage();
    const email = await signIn(viewer);
    expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role: "viewer" } })).status()).toBe(200);
    await viewer.goto(url, { timeout: 120_000 });
    const locked = viewer.locator("[data-builder-screen]");
    await expect(locked).toBeVisible({ timeout: 90_000 });
    await expect(viewer.getByText("You can read this item. Owners and admins edit it.")).toBeVisible();
    // Lessons are not sent to someone who only reads: none are listed, nothing to add or publish, and no sales page.
    for (const gone of ["[data-builder-publish]", "[data-builder-add]", '[data-builder-section="sales"]', '[data-builder-section="structure"]']) await expect(locked.locator(gone)).toHaveCount(0);
    await expect(locked.getByRole("button", { name: "Undo" })).toHaveCount(0);
    await expect(locked).not.toContainText("Saved");
    await expect(locked.getByRole("button", { name: "Add cover" })).toHaveCount(0);
    if (width > 1024) { await expect(locked.locator("#builder-title")).toBeDisabled(); await expect(locked.locator("#builder-summary")).toBeDisabled(); }
    else { await locked.locator("[data-builder-profile]").click(); await expect(viewer.locator("#product-title")).toBeDisabled(); await viewer.keyboard.press("Escape"); }
    await settleForAxe(viewer);
    expect((await new AxeBuilder({ page: viewer }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `viewer ${width}`).toEqual([]);
    await viewer.screenshot({ path: `${process.env.HARVEST_E2E_SHOTS ?? "docs/screenshots/course-builder-desktop"}/viewer-${width}.png` });
    await context.close();
  }
});
