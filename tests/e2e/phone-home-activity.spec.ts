import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { crc32, deflateSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { phoneTopRow, unifiedNavOn } from "./helpers/unified-nav";

// Harvest Mobile M3b (4 Dec 2026): trend lines on the Home figure cards (stat-card12 sparkline), Recently opened (list-block16), the Activity
// page (timeline-block3) and the community picture on the Home tiles (avatar5). The phone menu is the default phone layout; the desktop
// sidebar is unchanged. Synthetic data, the local test database and the loopback storage mock only. Screenshots go to HOME_SHOTS (default
// audit-shots/); they are never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.HOME_SHOTS ?? "audit-shots";

const post = (page: Page, url: string, data: unknown, headers: Record<string, string> = {}) =>
  page.request.post(url, { headers: { origin, ...headers }, data, timeout: 120_000 });
async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

/** A real square PNG, so the picture decodes in the browser. */
function png(size = 96) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = y * (size * 3 + 1) + 1 + x * 3; raw[at] = 60 + x; raw[at + 1] = 120 + y; raw[at + 2] = 90;
  }
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length, 0); out.write(type, 4, "ascii"); data.copy(out, 8);
    out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length); return out;
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

async function tapTargets(page: Page) {
  for (const target of await page.locator("main").locator("a, button").all()) {
    await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const box = await target.boundingBox();
    if (!box) continue;
    const hit = await target.evaluate((el, y) => { const r = el.getBoundingClientRect(); const x = r.left + r.width / 2;
      return [y - 21, y + 21].every((at) => { const found = document.elementFromPoint(x, at); return !!found && (found === el || el.contains(found)); }); }, box.y + box.height / 2);
    expect(hit || box.height >= 44, `${await target.textContent()} tap target`).toBe(true);
  }
  await page.locator("main").evaluate((el) => el.scrollTo(0, 0));
}

async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} overflow`).toBe(true);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
    await page.screenshot({ path: `${dir}/${name}-390-${mode}-full.png`, fullPage: true });
  }
}

test("phone Home: trend lines, community picture, Recently opened and the Activity page, light and dark with axe", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, api = `/api${root}`;
  const groups: string[] = [];
  for (const [name, slug] of [["Harvest", "harvest"], ["Prayer Room", "prayer-room"], ["Discipleship", "discipleship"]]) {
    const response = await post(page, `${api}/communities`, { name, slug: `${slug}-${randomUUID().slice(0, 6)}` });
    expect(response.ok()).toBe(true);
    groups.push(((await response.json()) as { id: string }).id);
  }
  const fund = await (await post(page, `${api}/fundraising`, { title: "Synthetic general fund", goalCents: "100000", currency: "EUR" }, { "idempotency-key": randomUUID() })).json();
  const people: string[] = [];
  for (const [n, amount, days] of [[1, "10000", 2], [2, "15000", 9], [3, "25000", 23], [4, null, 0]] as const) {
    const person = await (await post(page, `${api}/contacts`, { name: `Synthetic Supporter ${n}`, email: `activity-${n}-${randomUUID().slice(0, 6)}@example.invalid` })).json();
    people.push(person.id);
    if (amount) expect((await post(page, `${api}/fundraising/${fund.id}/gifts`, { amountCents: amount, giftDate: daysAgo(days), contactId: person.id, confirmed: true }, { "idempotency-key": randomUUID() })).ok()).toBe(true);
  }
  const me = ((await (await page.request.get(`${api}/crm/tasks?assignee=any`)).json()) as { members: { id: string }[] }).members[0].id;
  const task = await (await post(page, `${api}/crm/tasks`, { title: "Thank the new givers", assigneeUserId: me })).json();
  expect((await page.request.patch(`${api}/crm/tasks/${task.id}`, { headers: { origin }, data: { status: "done", version: task.version } })).ok()).toBe(true);


  await test.step("a square community picture, set in the editor, fills the Home tile", async () => {
    await page.goto(`${root}/communities/${groups[0]}/edit`);
    const zone = page.getByTestId("cover-zone").first();
    await expect(zone).toBeVisible();
    await page.getByTestId("cover-input").first().setInputFiles({ name: "harvest.png", mimeType: "image/png", buffer: png() });
    await expect(page.getByTestId("cover-image").first()).toBeVisible({ timeout: 60_000 });
  });

  await test.step("opening a person and a community records them for Recently opened", async () => {
    await page.goto(`${root}/crm/people/${people[0]}`);
    await expect(page.getByRole("heading", { name: "Synthetic Supporter 1" }).first()).toBeVisible();
    await page.goto(`${root}/communities/${groups[1]}/edit`);
    await expect(page.getByTestId("cover-zone").first()).toBeVisible();
  });

  await test.step("Home: trend lines under both figures, the picture tile and Recently opened", async () => {
    const main = page.locator("main");
    await expect.poll(async () => {
      await page.goto(`${root}/home`);
      return main.locator(unifiedNavOn ? '[data-home-group="recent"] a' : "[data-home-recent] a").count();
    }, { timeout: 30_000 }).toBe(3);
    // Newest first: the second community, the person, then the community whose picture was set in its editor.
    await expect(main.locator(unifiedNavOn ? '[data-home-group="recent"] a' : "[data-home-recent] a")).toHaveText([/Prayer Room.*Community/, /Synthetic Supporter 1.*Person/, /Harvest.*Community/]);
    // Empty sections still show (founder, 4 Dec 2026): Notifications and Today's focus with their empty line.
    await expect(main.getByRole("heading", { level: 2 })).toHaveText(unifiedNavOn ? ["Favorites", "My work", "Active projects", "Recent", "Pinned"] : ["Your communities", "Quick actions", "Ministry analytics", "Notifications", "Today’s focus", "Recently opened"]);
    // The charts left the phone Home with the unified menu (they live in Finance and Reports); the earlier Home keeps them.
    if (!unifiedNavOn) {
      await expect(main.locator('[data-home-figure="contacts"] [data-sparkline] svg')).toHaveCount(1);
      await expect(main.locator('[data-home-figure="giving"] [data-sparkline] svg')).toHaveCount(1);
      await expect(main.locator("[data-home-communities] a").first().locator("img")).toBeVisible();
      await expect(main.locator("[data-home-communities] a").nth(1).locator("img")).toHaveCount(0);
    }
    await tapTargets(page);
    await audit(page, "home-m3b");
    await scheme(page, "light");
  });

  await test.step("the Activity pill opens the feed, newest first, grouped by day", async () => {
    // Activity is Home's third section with the unified menu (the top row), the Overview page pill before.
    const pages = unifiedNavOn ? phoneTopRow(page) : page.getByRole("navigation", { name: "Pages" });
    await expect(pages.getByRole("link")).toHaveText(unifiedNavOn ? ["Today", "Calendar", "Activity"] : ["Dashboard", "Activity"]);
    await pages.getByRole("link", { name: "Activity" }).click();
    await expect(page).toHaveURL(new RegExp(`${root}/home/activity$`));
    await expect(pages.getByRole("link", { name: "Activity" })).toHaveAttribute("aria-current", "page");
    const rows = page.locator("[data-home-activity] li");
    await expect(rows.first()).toContainText("Task completed");
    await expect(rows.first()).toContainText("Thank the new givers");
    await expect(rows.filter({ hasText: "Gift recorded" })).toHaveCount(3);
    await expect(rows.filter({ hasText: "Today" }).first()).toBeVisible();
    await tapTargets(page);
    await audit(page, "activity");
  });

  // Same scale as the prototype shots (398 × 804 at 2x) for the side-by-side sheets.
  for (const mode of ["dark", "light"] as const) {
    const twin = await browser.newContext({ storageState: await page.context().storageState(), viewport: { width: 398, height: 804 }, deviceScaleFactor: 2, colorScheme: mode, reducedMotion: "reduce" });
    const phone = await twin.newPage();
    for (const [name, path, ready] of [["home-m3b", "/home", unifiedNavOn ? '[data-home-group="recent"]' : "[data-home-recent]"], ["activity", "/home/activity", "[data-home-activity]"]] as const) {
      await phone.goto(`${root}${path}`);
      await expect(phone.locator(ready)).toBeVisible();
      // The tile picture shows once the signed image has loaded (the initials stand in until then).
      if (name === "home-m3b" && !unifiedNavOn) await expect(phone.locator("[data-home-communities] a").first().locator("img")).toBeVisible();
      await scheme(phone, mode);
      await phone.screenshot({ path: `${dir}/${name}-398x2-${mode}.png` });
    }
    await twin.close();
  }

  await test.step("desktop: no Activity row in the sidebar, the Home dashboard as before", async () => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${root}/home`);
    await expect(page.locator("[data-ministry-home]")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Pages" })).toHaveCount(0);
    // The earlier desktop sidebar had no Activity row; with the unified menu Activity is Home's fourth section on the desktop too (founder direction, 17 Dec 2026).
    await expect(page.locator("[data-sidebar] a", { hasText: /^Activity$/ })).toHaveCount(unifiedNavOn ? 1 : 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `${dir}/home-m3b-1280-light.png` });
  });
  expect(errors).toEqual([]);
});
