import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { openPublishDrawer } from "./helpers/publish-drawer";
import { settleForAxe } from "./helpers/settle";

// The article's Publish drawer on a phone and a computer, light and dark: a new article, its date and time, and the published state with "Save
// changes". Local test database only; a social post and a newsletter are made as drafts and nothing is sent. SHOT_SCALE=2 for sharper pictures.
const expect = base.configure({ timeout: 30_000 });
const shots = process.env.PUBLISH_SHOTS ?? "/tmp/publish-drawer-shots";
test.use({ reducedMotion: "reduce", deviceScaleFactor: Number(process.env.SHOT_SCALE ?? 1) });

for (const [width, height] of [[390, 844], [1440, 900]] as const) for (const scheme of ["light", "dark"] as const) {
  test(`publish drawer at ${width}px, ${scheme}`, async ({ page }) => {
    test.setTimeout(600_000);
    await mkdir(shots, { recursive: true });
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme });
    const email = await signIn(page);
    // A writer with a name is offered the choice to be named on the article.
    const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
    await admin.connect();
    try { await admin.query("update users set name = 'Ruth Okafor' where email = $1", [email]); } finally { await admin.end(); }
    const headers = { origin };
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    const api = `/api/workspaces/${tenant}/blog`;
    expect((await page.request.get(api)).status()).toBe(200);
    const created = await (await page.request.post(`${api}/posts`, { headers, data: {} })).json() as { id: string; version: number };
    const saved = await page.request.put(`${api}/posts/${created.id}`, { headers, data: { version: created.version, title: "Why we light a candle", slug: `why-we-light-${width}-${scheme}`,
      body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Every Sunday in December, a child lights one candle at the front of the church." }] }] } } });
    expect(saved.ok(), await saved.text()).toBe(true);
    await page.goto(`/workspaces/${tenant}/blog/${created.id}`);
    const check = async (name: string) => {
      await settleForAxe(page);
      const found = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations;
      expect(found.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), name).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflow`).toBe(true);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, animations: "disabled" });
    };
    // On a phone publishing starts with "Next" under the text; the "..." menu has no second way in.
    if (width === 390) {
      await expect(page.locator("[data-blog-next]")).toBeVisible({ timeout: 180_000 });
      // A 44px tap target: the compact phone rule must not shrink it.
      expect((await page.locator("[data-blog-next]").boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
      await expect(page.locator("[data-blog-body] .docs-prose")).toBeVisible({ timeout: 180_000 });
      await check("editor");
      await page.locator("[data-blog-phone-menu]").click();
      await expect(page.getByRole("menuitem", { name: "Publish", exact: true })).toHaveCount(0);
      await page.keyboard.press("Escape");
    }
    let drawer = await openPublishDrawer(page);
    const main = drawer.locator("[data-publish-main]");
    await expect(main).toHaveText("Publish now");
    expect((await main.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    await expect(drawer.getByRole("switch", { name: "On your blog" })).toBeChecked();
    await expect(drawer.getByRole("switch", { name: "Make a social post too" })).toBeChecked();
    await expect(drawer.getByRole("switch", { name: "Add to a newsletter" })).not.toBeChecked();
    await expect(drawer.getByText("Coming soon")).toHaveCount(2);
    await check("publish");
    await drawer.locator("[data-blog-byline-choice]").scrollIntoViewIfNeeded();
    await check("publish-name");
    await drawer.getByRole("button", { name: /^When/ }).click();
    await drawer.getByLabel("When", { exact: true }).selectOption("later");
    await expect(main).toHaveText("Schedule");
    await check("publish-when");
    await drawer.getByLabel("When", { exact: true }).selectOption("now");
    await drawer.getByRole("switch", { name: "Add to a newsletter" }).click();
    await main.click();
    await expect(page.locator("[data-publish-drawer]")).toHaveCount(0, { timeout: 120_000 });
    // Both drafts were made, and nothing was sent: the article is live and the post and newsletter wait in their own editors.
    const linked = await (await page.request.get(`/api/workspaces/${tenant}/linked-drafts?source=article&sourceId=${created.id}`)).json() as { drafts: { target: string }[] };
    expect(linked.drafts.map((draft) => draft.target).sort()).toEqual(["newsletter", "social"]);
    drawer = await openPublishDrawer(page);
    await expect(drawer.locator("[data-blog-state]")).toContainText("Published");
    await expect(drawer.locator("[data-publish-main]")).toHaveText("Save changes");
    await expect(drawer.locator('[data-publish-extra="social"]')).toContainText("Draft made");
    await check("published");
  });
}
