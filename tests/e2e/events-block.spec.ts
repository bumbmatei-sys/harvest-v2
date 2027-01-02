import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { publicEvent } from "./helpers/public-events";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The Events block as in the drawings of 24 Dec 2026: the next three or chosen ones in the owner's order, the public page and "See all".
// Phone and computer, light and dark. Synthetic data only; nothing is sent.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/events-block";

async function look(page: Page, name: string, widths: [number, number][] = [[390, 844]]) {
  for (const [width, height] of widths) {
    await page.setViewportSize({ width, height });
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
  await page.setViewportSize({ width: 390, height: 844 });
}

test("a ministry puts its events on its page and a visitor sees them", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const headers = { origin };
  const created = await page.request.post("/api/workspaces", { headers, data: { name: "Harbour Light Church", audience: "church" }, timeout: 120_000 });
  expect(created.ok(), await created.text()).toBe(true);
  const tenant = (await created.json() as { tenantId: string }).tenantId, api = `/api/workspaces/${tenant}`, handle = `when-${Date.now().toString(36)}`;
  const day = 86_400_000, slugs: string[] = [];
  for (const [index, title] of ["Harvest supper", "New year prayer night", "Open kitchen", "Spring picnic on the hill"].entries()) {
    slugs.push((await publicEvent(page, tenant, title, new Date(Date.now() + (index + 2) * 6 * day), { location: index === 2 ? "Community hall, 12 Garden Street" : "12 Garden Street", online: index === 1, ...(index === 2 ? { timeZone: "Asia/Kolkata" } : {}) })).slug);
  }
  const owned = await (await page.request.get(`${api}/link-in-bio`)).json();
  const saved = await page.request.put(`${api}/link-in-bio`, { headers, data: { version: owned.version, handle, definition: { ...owned.draft, name: "Harbour Light Church", cover: false, blocks: [
    { type: "events", id: "block001", hidden: false, tab: "home", title: "Events", mode: "latest", slugs: [], seeAll: true }] } } });
  expect(saved.ok(), await saved.text()).toBe(true);

  const publish = async () => {
    const now = await (await page.request.get(`${api}/link-in-bio`)).json();
    const done = await page.request.post(`${api}/link-in-bio/publication`, { headers, data: { action: "publish", version: now.version }, timeout: 120_000 });
    expect(done.ok(), await done.text()).toBe(true);
  };
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.locator('[data-image-slot="circle"] input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from((await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 600, height: 600 }), c = canvas.getContext("2d")!;
    c.fillStyle = "#1d455a"; c.fillRect(0, 0, 600, 600); c.fillStyle = "#ffffff"; c.font = "600 240px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("HL", 300, 316);
    return canvas.toDataURL("image/png");
  })).split(",")[1], "base64") });
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect(page.locator('[data-image-slot="circle"]')).toHaveAttribute("data-filled", "true", { timeout: 90_000 });

  const fields = page.locator("[data-article-block-fields]");
  const openBlock = () => page.getByRole("button", { name: "Events", exact: true }).click();
  await openBlock();
  await expect(fields.locator("[data-article-latest]")).toHaveCount(3);
  await look(page, "editor-next");
  await publish();

  const visitor = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const pub = await visitor.newPage(), block = pub.locator("[data-bio-events]");
  await pub.goto(`/@${handle}`);
  await expect(block.locator("[data-bio-event=feature]")).toContainText("Harvest supper");
  // The time says whose clock it is: a visitor elsewhere would read it as their own.
  await expect(block.locator("[data-bio-event=feature]")).toContainText(/\d:\d{2}(\s?[AP]M)?\s+(UTC|GMT[+-]?\d*|[A-Z]{3,4})/);
  await expect(block.locator("[data-bio-event=row]")).toHaveCount(2);
  await look(pub, "page", [[390, 844], [1440, 900]]);
  // A long zone name and place take a second line on the narrowest phone instead of being cut.
  await pub.setViewportSize({ width: 360, height: 780 });
  const long = block.locator("[data-bio-event=row]", { hasText: "Open kitchen" }).getByText("Community hall", { exact: false });
  await expect(long).toContainText("GMT+5:30");
  expect(await long.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  await pub.setViewportSize({ width: 390, height: 844 });
  await block.locator("[data-bio-see-all]").click();
  await expect(pub).toHaveURL(new RegExp(`/@${handle}/events$`), { timeout: 120_000 });
  await expect(pub.locator("[data-bio-event]")).toHaveCount(4);
  await look(pub, "all", [[390, 844], [1440, 900]]);
  await pub.locator("[data-bio-event=feature]").click();
  await expect(pub).toHaveURL(new RegExp(`/@${handle}/events/${slugs[0]}$`), { timeout: 120_000 });

  // Chosen, in the owner's order; search narrows the list.
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await openBlock();
  await fields.locator('[data-article-mode="chosen"]').click();
  await fields.locator("[data-article-pick]").click();
  const sheet = page.locator("[data-article-choose]");
  await sheet.getByRole("searchbox").fill("picnic");
  await expect(sheet.locator("[data-article-option]")).toHaveCount(1);
  await sheet.locator(`[data-article-option="${slugs[3]}"]`).click();
  await sheet.getByRole("searchbox").fill("");
  await sheet.locator(`[data-article-option="${slugs[1]}"]`).click();
  await look(page, "editor-pick");
  await sheet.getByRole("button", { name: "Add 2 events" }).click();
  await expect(fields.locator("[data-article-chosen]")).toHaveCount(2);
  await look(page, "editor-choose");
  await expect.poll(async () => (await (await page.request.get(`${api}/link-in-bio`)).json()).draft.blocks[0].slugs.length, { timeout: 60_000 }).toBe(2);
  await publish();
  await pub.goto(`/@${handle}`);
  await expect(block.locator("[data-bio-event=feature]")).toContainText("Spring picnic on the hill");
  await expect(block.locator("[data-bio-event=row]")).toHaveCount(1);
  await visitor.close();
});
