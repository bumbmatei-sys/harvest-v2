import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Every main phone screen at 390 with the scripts held: what stands above the fold at first paint must stand there once ready.
const words = () => [...document.querySelectorAll("nav, [role=tablist]")].flatMap((row) => {
  const items = [...row.querySelectorAll("[data-chip], [role=tab], [data-phone-tab]")].filter((node) => node.getBoundingClientRect().width > 1 && node.getBoundingClientRect().top < 844);
  return items.length ? [items.map((node) => (node.textContent ?? "").trim().replace(/\s*\d+$/, "")).join(" · ")] : [];
}).join(" / ");
const snapshot = () => [...document.querySelectorAll("button, a[href], input, h1, h2, h3, [role=tab]")].flatMap((node) => {
  const box = node.getBoundingClientRect(), style = getComputedStyle(node);
  if (box.width < 2 || box.height < 2 || box.top >= 844 || box.bottom <= 0 || box.right <= 0 || box.left >= 390 || style.visibility === "hidden" || node.closest("[data-sonner-toaster]")) return [];
  const name = (node.getAttribute("aria-label") || node.textContent || node.getAttribute("placeholder") || node.tagName).trim().replace(/\s+/g, " ").slice(0, 40);
  return [{ key: `${node.tagName} ${name}`, x: Math.round(box.left), y: Math.round(box.top) }];
});

test("main phone screens stand still between first paint and ready, chips and tabs in the same words and order", async ({ page }) => {
  test.setTimeout(1_800_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  let release = () => {}, gate = Promise.resolve();
  await page.route("**/_next/static/**/*.js*", async (route) => { await gate; await route.continue().catch(() => undefined); });
  const w = `/workspaces/${tenant}`;
  // The screens that stand still (23 Dec 2026). Known to move and owned or waiting elsewhere, so not listed: social inbox, newsletter, blog, link in bio,
  // the personal calendar (its day is the browser's), Churches (the map's own style decides the layout) and Profile.
  const paths = ["home", "crm/people", "crm/tasks", "crm/companies", "crm/pipelines", "crm/reports", "crm/forms", "crm/imports", "campaigns", "giving/ledger", "giving/gifts", "giving/recurring", "giving/fundraising", "giving/ways-to-give",
    "events", "volunteers", "files", "docs", "calendar", "social/dashboard", "social/publish", "pages", "communities", "courses", "store", "social/ads", "connect/links", "connect/follow-up", "content", "reading-plans", "social/auto-dm", "products"]
    .map((path) => `${w}/${path}`).concat(["welcome", "events", "communities", "connect", "learning", "resources", "saved", "notes", "prayer", "serving", "activity"].map((path) => `/account/${path}`), "/discover");
  const jumping: string[] = [];
  for (const path of paths) {
    gate = new Promise<void>((done) => { release = done; });
    const response = await page.goto(path, { waitUntil: "commit" }).catch(() => null);
    if (!response || response.status() >= 400) { jumping.push(`${path} did not open (${response?.status()})`); release(); continue; }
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
    if (moved.length) jumping.push(`${path.replace(w, "~")}: ${moved.slice(0, 8).join(" | ")}`);
  }
  expect(jumping).toEqual([]);
});
