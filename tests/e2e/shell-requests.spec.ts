import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Speed (14 Dec): on staging every request may start a fresh server copy that spends 1 to 4 s of CPU loading the app, so the shell must not send a
// burst of requests of its own. The sidebar asks for a page ahead only when a mouse points at its link (or the keyboard reaches it), and the two
// notification bells (desktop and phone, both mounted) share one read that page changes reuse for 30 seconds.
const expect = base.configure({ timeout: 30_000 });
test.use({ viewport: { width: 1440, height: 900 } });

function watch(page: Page) {
  const prefetched: string[] = [], notices: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== origin) return;
    if (request.headers()["next-router-prefetch"] === "1") prefetched.push(url.pathname);
    if (request.method() === "GET" && /^\/api\/workspaces\/[^/]+\/crm\/notifications$/.test(url.pathname)) notices.push(url.pathname);
  });
  return { prefetched, notices };
}

test("the shell sends no burst: sidebar links prefetch on pointing only, and the bells read once across page changes", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  const seen = watch(page);
  await page.goto(`${root}/crm/people`);
  const sidebar = page.locator("[data-sidebar=sidebar]").first();
  const links = sidebar.locator(`a[href^="${root}/"]:visible`);
  await expect(links.first()).toBeVisible();
  const raw = await links.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href") ?? ""));
  const hrefs = raw.map((href) => new URL(href, origin).pathname);
  expect(hrefs.length).toBeGreaterThan(3);
  // Next would prefetch every link in view right after load; give it time to (and the streamed page time to show its own links, such as
  // People's Import button, which arrives after the sidebar), then check none of the sidebar's did.
  await page.waitForTimeout(3_000);
  // The page itself may link to the same pages (People's Import button goes to Imports) and those page links keep Next's prefetch, so only
  // pages that no link outside the sidebar points to can show that the sidebar's own links stay quiet.
  const outside = await page.locator(`a[href^="${root}/"]:visible`).evaluateAll((nodes) =>
    nodes.filter((node) => !node.closest("[data-sidebar=sidebar]")).map((node) => node.getAttribute("href") ?? ""));
  const elsewhere = new Set(outside.map((href) => new URL(href, origin).pathname));
  const sidebarOnly = hrefs.filter((path) => !elsewhere.has(path));
  expect(sidebarOnly.length).toBeGreaterThan(3);
  expect(seen.prefetched.filter((path) => sidebarOnly.includes(path))).toEqual([]);

  // Pointing at a link with the mouse asks for that page ahead.
  // Plain page links only (no query), other than the page on screen.
  const others = [...new Set(raw)].filter((href) => !href.includes("?") && href !== `${root}/crm/people`);
  // A link only the sidebar points to (the page on screen links some others itself, and those are already prefetched).
  const targetHref = others.find((href) => sidebarOnly.includes(new URL(href, origin).pathname)) ?? others[0];
  const target = sidebar.locator(`a[href="${targetHref}"]:visible`).first();
  const ahead = page.waitForRequest((request) => new URL(request.url()).pathname === targetHref && request.headers()["next-router-prefetch"] === "1");
  await target.hover();
  await ahead;

  // Three page changes inside 30 seconds: the bells' one read from the first load serves them all.
  expect(seen.notices).toHaveLength(1);
  // Each click takes the next sidebar link that is visible now (the unified menu folds the other destinations, so the list changes as the page does).
  const visited = new Set<string>([`${root}/crm/people`]);
  for (let step = 0; step < 3; step++) {
    const hrefsNow = await sidebar.locator(`a[href^="${root}/"]:visible`).evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href") ?? ""));
    const href = hrefsNow.find((candidate) => !candidate.includes("?") && !visited.has(candidate))!;
    visited.add(href);
    await sidebar.locator(`a[href="${href}"]:visible`).first().click();
    await expect(page).toHaveURL((url) => url.pathname === href);
  }
  await page.waitForTimeout(1_000);
  expect(seen.notices).toHaveLength(1);
});
