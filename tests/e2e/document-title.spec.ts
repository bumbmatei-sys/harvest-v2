import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

const expect = baseExpect.configure({ timeout: 30_000 }); // the dev server compiles each route on its first visit

// A client-side navigation never leaves the document without a title (axe `document-title`, and what a screen reader or a tab shows).

async function emptyTitles(page: Page) {
  return page.evaluate(() => (window as unknown as { emptyTitles: string[] }).emptyTitles.splice(0));
}
/** The titles that are not in <head>: only the fallback may be one, and only once the page has been parsed. */
function outsideHead(page: Page) {
  return page.evaluate(() => [...document.getElementsByTagName("title")].filter((element) => !document.head.contains(element))
    .map((element) => `${element.parentElement?.tagName}:${element.textContent}`));
}
async function push(page: Page, path: string) {
  await page.evaluate((to) => (window as unknown as { next: { router: { push(to: string): void } } }).next.router.push(to), path);
}

test("the title is never empty while pages change, and each page's own title wins", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const workspace = await (await page.request.post("/api/workspaces", { headers: { origin }, data: { audience: "church", name: "Harvest title ministry" } })).json();
  const root = `/workspaces/${workspace.tenantId}/crm`;

  await page.goto(`${root}/people`);
  await expect(page).toHaveTitle(/^People\b/);
  await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true");
  await page.waitForLoadState("networkidle"); // the first page has fully arrived
  // From here on every DOM change is checked, so a gap of a few milliseconds counts.
  await page.evaluate(() => {
    const seen: string[] = []; (window as unknown as { emptyTitles: string[] }).emptyTitles = seen;
    new MutationObserver(() => { if (!document.title.trim()) seen.push(location.pathname); }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  for (const [path, title] of [[`${root}/companies`, /^Organizations\b/], [`${root}/tasks`, /^Tasks\b/], [`${root}/people`, /^People\b/]] as const) {
    await push(page, path);
    await expect(page).toHaveTitle(title);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible(); // the page itself has arrived too
    expect(await emptyTitles(page), path).toEqual([]);
  }
  // The gap above depends on timing (it shows mostly on a route's first compile), so also do what React does in it: take the page's title away.
  expect(await page.evaluate(() => { document.head.querySelectorAll("title").forEach((element) => element.remove()); return document.title; })).toBe("Harvest");
});

// The fallback must not be in the document while React hydrates a streaming page: React would adopt it as its own title, show it on later
// navigations in place of the page's title, and remove it for good.
test("after opening a slow streaming page, later navigations show their own titles and the fallback stays last", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const workspace = await (await page.request.post("/api/workspaces", { headers: { origin }, data: { audience: "church", name: "Harvest slow title ministry" } })).json();
  const root = `/workspaces/${workspace.tenantId}/crm`;
  await page.goto(`${root}/people`); // compiled and warm before it is held back
  await expect(page).toHaveTitle(/^People\b/);

  // The disposable test database only: hold the contacts table so the page's own read waits and the rest of the HTML streams in late.
  const lock = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await lock.connect();
  try {
    await lock.query("begin");
    await lock.query("lock table contacts in access exclusive mode");
    await page.goto(`${root}/people`, { waitUntil: "commit" });
    await expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true"); // React is hydrating while the page streams
    expect(await page.evaluate(() => document.readyState)).toBe("loading");
    expect(await outsideHead(page), "no fallback for React to adopt while it hydrates").toEqual([]);
  } finally {
    await lock.query("rollback").catch(() => {});
    await lock.end();
  }
  await page.waitForLoadState("load");
  await expect(page).toHaveTitle(/^People\b/);
  for (const [path, title] of [[`${root}/companies`, /^Organizations\b/], [`${root}/tasks`, /^Tasks\b/]] as const) {
    await push(page, path);
    await expect(page).toHaveTitle(title);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page).toHaveTitle(title);
  }
  expect(await outsideHead(page)).toEqual(["HTML:Harvest"]);
});
