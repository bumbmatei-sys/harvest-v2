import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Desktop polish from the design review: page titles that match, a Store whose tools fill the width, events that do not tick themselves,
// readable preview dates, an icon in place of the repeated "Edit", and no sideways scroll at 1280. Synthetic data only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

test("desktop polish: store, events, audience, forms and connect at 1280", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`;
  const noSideways = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.goto(`${root}/store`);
  await expect(page.getByRole("heading", { level: 1, name: "Products" })).toBeInViewport();
  const tools = page.locator("[data-store-tools] ul");
  await expect(page.locator("[data-store-tool]").first()).toBeVisible();
  const gap = await tools.evaluate((list) => list.getBoundingClientRect().right - list.lastElementChild!.getBoundingClientRect().right);
  expect(Math.abs(gap)).toBeLessThanOrEqual(1);
  await noSideways();

  // The title stands clear of the card under it.
  const title = (await page.getByRole("heading", { level: 1, name: "Products" }).boundingBox())!;
  const under = (await page.locator("[data-store-dashboard] > h1 + *").boundingBox())!;
  expect(under.y - (title.y + title.height)).toBeGreaterThanOrEqual(20);

  // A long title gives way in the Courses and Products tables: the row's buttons stay inside them.
  const long = "A very long course title about prayer, scripture and serving our neighbours together through the whole of Lent";
  for (const [kind, list] of [["course", "courses"], ["download", "products"]] as const) {
    const made = await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind, title: long, slug: `long-${list}-${Date.now()}` } });
    expect(made.status(), await made.text()).toBeLessThan(300);
    await page.goto(`${root}/${list}`);
    const table = page.getByRole("table");
    const edit = (await table.getByRole("link", { name: new RegExp(`^Edit`) }).first().boundingBox())!;
    const area = (await table.locator("xpath=..").boundingBox())!;
    expect(edit.x + edit.width, list).toBeLessThanOrEqual(area.x + area.width + 1);
    await noSideways();
  }

  await page.goto(`${root}/store/analytics`);
  await expect(page.getByRole("heading", { level: 1, name: "Store analytics" })).toBeVisible();

  await page.goto(`${root}/events/new`);
  const ticked = page.locator("[data-slot=editor-step-indicator][data-state=done]").filter({ visible: true });
  await expect(page.locator("#event-title")).toBeVisible();
  // The visitor's view beside the rows says the day in words.
  const preview = page.locator("[data-event-live-preview]");
  await expect(preview).toContainText(/[A-Z][a-z]+day, [A-Z][a-z]+ \d{1,2}/);
  await expect(preview).not.toContainText(/\d{4}-\d{2}-\d{2}/);
  // The field is drawn before the page is interactive, so a fill can be lost: repeat it until the draft shows it.
  await expect(async () => {
    await page.locator("#event-title").fill("Sunday gathering");
    await expect(preview.getByText("Sunday gathering")).toBeVisible({ timeout: 2_000 });
  }).toPass();
  await noSideways();

  await page.goto(`${root}/products/new/course`);
  // A new course is the builder with nothing done yet.
  await expect(page.locator("[data-course-builder]")).toBeVisible();
  await expect(page.locator("[data-builder-block]")).toHaveCount(0);
  await expect(ticked).toHaveCount(0);

  await page.goto(`${root}/newsletter/audience`);
  await expect(page.getByRole("heading", { name: /^Audience/ })).toBeVisible();
  await noSideways();
  const strip = page.getByRole("navigation", { name: "Status", exact: true });
  if (await strip.count()) expect(await strip.evaluate((nav) => nav.scrollWidth <= nav.clientWidth)).toBe(true);

  await page.goto(`${root}/connect/follow-up`);
  await expect(page.getByRole("navigation", { name: "Filter by state" }).filter({ visible: true }).getByRole("link", { name: "All", exact: true })).toHaveAttribute("aria-current", "page");
  await noSideways();

  await page.goto(`${root}/connect/links`);
  const search = page.getByRole("searchbox", { name: /Search/ }).filter({ visible: true });
  const chips = page.getByRole("navigation").filter({ has: page.getByRole("link", { name: "Paused" }) }).filter({ visible: true });
  const searchBox = (await search.boundingBox())!, chipsBox = (await chips.boundingBox())!;
  expect(chipsBox.x - (searchBox.x + searchBox.width)).toBeLessThanOrEqual(16);
});
