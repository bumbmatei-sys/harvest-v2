import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

const expect = baseExpect.configure({ timeout: 30_000 }); // the dev server compiles each route on its first visit

// A client-side navigation never leaves the document without a title (axe `document-title`, and what a screen reader or a tab shows).

async function emptyTitles(page: Page) {
  return page.evaluate(() => (window as unknown as { emptyTitles: string[] }).emptyTitles.splice(0));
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
