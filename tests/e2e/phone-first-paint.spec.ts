import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { showAds } from "./helpers/ads";

// Every main phone screen at 390 with the scripts held: what stands above the fold at first paint must stand there once ready.
const words = () => [...document.querySelectorAll("nav, [role=tablist]")].flatMap((row) => {
  const items = [...row.querySelectorAll("[data-chip], [role=tab], [data-phone-tab]")].filter((node) => node.getBoundingClientRect().width > 1 && node.getBoundingClientRect().top < 844);
  return items.length ? [items.map((node) => (node.textContent ?? "").trim().replace(/\s*\d+$/, "")).join(" · ")] : [];
}).join(" / ");
// The demo ministry: lists with rows, which an empty one cannot show (cards swapped for rows, a balance arriving late).
async function seedDemo(email: string) {
  const mailbox = process.env.HARVEST_E2E_MAILBOX!;
  const [database, admin, keys] = await Promise.all(["database", "admin", "crm-keys"].map((suffix) => readFile(`${mailbox}.${suffix}`, "utf8")));
  const { stdout } = await promisify(execFile)(process.execPath, ["node_modules/tsx/dist/cli.mjs", "--import", "./scripts/server-only-node.mjs", "scripts/demo-ministry-seed.ts"], {
    env: { ...process.env, ...JSON.parse(keys), NODE_ENV: "test", HARVEST_ENV: "test", HARVEST_DEMO_SEED: "1", DATABASE_URL: database, HARVEST_DEMO_ADMIN_URL: admin, HARVEST_DEMO_OWNER_EMAIL: email },
    timeout: 240_000 });
  return JSON.parse(stdout.trim().split("\n").at(-1)!) as { tenantId: string };
}
const snapshot = () => [...document.querySelectorAll("button, a[href], input, h1, h2, h3, [role=tab]")].flatMap((node) => {
  const box = node.getBoundingClientRect(), style = getComputedStyle(node);
  if (box.width < 2 || box.height < 2 || box.top >= 844 || box.bottom <= 0 || box.right <= 0 || box.left >= 390 || style.visibility === "hidden" || node.closest("[data-sonner-toaster]")) return [];
  // The unseen form copy of a checkbox (aria-hidden, no opacity) is not something a person sees move.
  if (node.getAttribute("aria-hidden") === "true" && style.opacity === "0") return [];
  const words = node.tagName === "INPUT" ? `${node.getAttribute("aria-label") ?? ""} [${node.getAttribute("placeholder") ?? ""}]` : node.getAttribute("aria-label") || node.textContent || node.tagName;
  // The bell keeps its place while its count arrives: "Notifications" becomes "Notifications, 3 unread".
  return [{ key: `${node.tagName} ${words.trim().replace(/\s+/g, " ").replace(/^(Notifications), \d+ unread$/, "$1").slice(0, 40)}`, x: Math.round(box.left), y: Math.round(box.top) }];
});

// The screens that stand still (23 Dec 2026). Known to move and owned or waiting elsewhere, so not listed: social inbox, newsletter, blog, link in bio,
// the personal calendar (its day is the browser's), Churches (the map's own style decides the layout) and Profile.
const ministry = ["home", "crm/people", "crm/tasks", "crm/companies", "crm/pipelines", "crm/reports", "crm/forms", "crm/imports", "campaigns", "giving/ledger", "giving/gifts", "giving/recurring", "giving/fundraising", "giving/ways-to-give",
  "events", "volunteers", "files", "docs", "calendar", "social/dashboard", "social/publish", "pages", "communities", "courses", "store", "social/ads", "connect/links", "connect/follow-up", "content", "reading-plans", "social/auto-dm", "products"];
const personal = ["welcome", "events", "communities", "connect", "learning", "resources", "saved", "notes", "prayer", "serving", "activity"];

/** Opens each path with the scripts held, then lets them run, and says what moved. */
async function jumps(page: Page, paths: string[]) {
  let release = () => {}, gate = Promise.resolve();
  await page.route("**/_next/static/**/*.js*", async (route) => { await gate; await route.continue().catch(() => undefined); });
  const jumping: string[] = [];
  for (const path of paths) {
    const name = path.replace(/^\/workspaces\/[0-9a-f-]+/, "~");
    gate = new Promise<void>((done) => { release = done; });
    const response = await page.goto(path, { waitUntil: "commit" }).catch(() => null);
    if (!response || response.status() >= 400) { jumping.push(`${name} did not open (${response?.status()})`); release(); continue; }
    await page.waitForFunction(() => document.readyState !== "loading" && document.body.innerText.length > 0, undefined, { timeout: 60_000 }).catch(() => undefined);
    await page.waitForTimeout(700);
    const before = await page.evaluate(snapshot), said = await page.evaluate(words);
    release();
    await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => undefined);
    await page.waitForTimeout(1200);
    const after = await page.evaluate(snapshot);
    const moved = before.flatMap((one) => {
      const same = after.filter((other) => other.key === one.key);
      if (!same.length) return [`${one.key} @${one.y} GONE`];
      const near = Math.min(...same.map((other) => Math.max(Math.abs(other.x - one.x), Math.abs(other.y - one.y))));
      return near > 4 ? [`${one.key} @${one.y} moved ${near}`] : [];
    });
    const now = await page.evaluate(words);
    if (now !== said) moved.push(`chips "${said}" became "${now}"`);
    if (moved.length) jumping.push(`${name}: ${moved.slice(0, 8).join(" | ")}`);
  }
  return jumping;
}

test("main phone screens stand still between first paint and ready, chips and tabs in the same words and order", async ({ page }) => {
  await showAds(page);
  test.setTimeout(1_800_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Hope Church", audience: "church" } })).json()).tenantId as string;
  expect(await jumps(page, [...ministry.map((path) => `/workspaces/${tenant}/${path}`), ...personal.map((path) => `/account/${path}`), "/discover"])).toEqual([]);
});

test("with people, tasks, events and money in the lists they stand still too, and the computer keeps its own screens", async ({ page }) => {
  await showAds(page);
  test.setTimeout(1_800_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const { tenantId } = await seedDemo(await signIn(page)), at = (path: string) => `/workspaces/${tenantId}/${path}`;
  expect(await jumps(page, ministry.map(at))).toEqual([]);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  // The computer, straight after the phone: its own search words, and event cards, not the phone's rows.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(at("files"));
  await expect(page.getByTestId("files-search")).toHaveAttribute("placeholder", "Search files and folders");
  await page.goto(at("events"));
  await expect(page.locator("main").getByRole("listitem").first()).toBeVisible();
  await expect(page.locator("[data-events-phone-rows]")).toHaveCount(0);
});

test("courses, products, forms and joined communities come with the first paint", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const headers = { origin }, tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Hope Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`, root = `/workspaces/${tenant}`, stamp = Date.now().toString(36);
  const made = async (path: string, data: unknown) => { const response = await page.request.post(`${api}/${path}`, { headers, data }); expect(response.ok(), path).toBe(true); return await response.json() as { id: string; version: number }; };
  await made("catalog", { kind: "course", slug: `first-steps-${stamp}`, title: "First steps", summary: "Two short lessons.", visibility: "unlisted", lessons: [] });
  await made("catalog", { kind: "download", slug: `prayer-guide-${stamp}`, title: "Prayer guide", summary: "Weekly readings.", visibility: "unlisted" });
  await made("crm/forms", { template: "prayer", destination: { type: "people" } });
  const community = await made("communities", { name: "Hope Bible Study", slug: `hope-study-${stamp}` });
  const settings = await (await page.request.patch(`${api}/communities/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json() as { version: number };
  await made(`communities/${community.id}/publish`, { version: settings.version, published: true });

  // With the scripts held, the page is what the server drew: the phone's own rows, not a table that is swapped later.
  const held = "**/_next/static/**/*.js*";
  const lists = [["courses", "[data-product-row]"], ["products", "[data-product-row]"], ["crm/forms", "[data-form-row]"], ["communities?view=joined", "[data-community-row]"]] as const;
  for (const [path, row] of lists) {
    let release = () => {}; const gate = new Promise<void>((done) => { release = done; });
    await page.route(held, async (route) => { await gate; await route.continue().catch(() => undefined); });
    await page.goto(`${root}/${path}`, { waitUntil: "commit" });
    const rows = page.locator(`main ${row}`).filter({ visible: true });
    await expect(rows.first(), path).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("main table").filter({ visible: true }), path).toHaveCount(0);
    const first = await rows.first().boundingBox();
    release();
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => undefined);
    await page.waitForTimeout(1200);
    const ready = await rows.first().boundingBox();
    expect(Math.abs((ready?.y ?? 9999) - (first?.y ?? 0)), `${path}: the first row moved`).toBeLessThanOrEqual(4);
  }

  // A page inside Audience is a list screen like People (#1047): its filters are behind the header's More actions, there with the first paint.
  await page.goto(`${root}/newsletter/audience/subscribed`);
  const more = page.locator("main").getByRole("button", { name: "More actions", exact: true });
  await expect(more).toBeVisible();
  await more.click();
  await page.getByRole("dialog").getByRole("button", { name: "Sort & filter" }).click();
  await expect(page.getByRole("dialog").filter({ hasText: "More filters" })).toBeVisible();
  await page.keyboard.press("Escape");

  // A tablet turned and turned back: what the server is told about the width is the width now.
  const kept = async () => (await page.context().cookies()).find((cookie) => cookie.name === "harvest-narrow")?.value;
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto(`${root}/files`);
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.setViewportSize({ width: 1180, height: 820 });
  await expect.poll(kept).toBe("0");
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect.poll(kept).toBe("1");
});
