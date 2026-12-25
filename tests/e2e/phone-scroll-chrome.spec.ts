import { mkdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { revealPhoneTabs } from "./helpers/phone-menu";
import { openTab, unifiedNavOn } from "./helpers/unified-nav";

// Phones hide the bottom tab bar on scroll down (founder, 12 Dec 2026): the tab bar slides away, the dock's pill row slides down into its place,
// and both come back on scroll up; the top bar stays. Ministry list (scrolls inside #main-content) and a free app page (scrolls the window), at 390;
// reduced motion is instant; keyboard focus and a focused field show it; 1440 is unchanged. Synthetic data only. Before and after screenshots at
// deviceScaleFactor 2 go to SCROLL_SHOTS when set (never committed).
const expect = base.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000 });
const shots = process.env.SCROLL_SHOTS;
const hidden = (page: Page) => expect(page.locator("html")).toHaveAttribute("data-chrome-hidden", "");
const shown = (page: Page) => expect(page.locator("html")).not.toHaveAttribute("data-chrome-hidden");
const tabs = (page: Page) => page.locator("[data-phone-tabs]");
const pills = (page: Page) => page.locator("[data-phone-dock]").getByRole("navigation", { name: "Pages" });
/** Real wheel scrolling over the middle of the screen, so the browser fires scroll events on the page's own scroller. */
async function wheel(page: Page, dy: number) {
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.wheel(0, dy);
}
/** Waits for the dock's movement to finish (no fixed wait): its transform stops changing between two animation frames. */
const settled = (page: Page) => page.waitForFunction(() => new Promise<boolean>((resolve) => {
  const read = () => getComputedStyle(document.querySelector("[data-phone-dock]")!).transform + getComputedStyle(document.querySelector("[data-phone-tabs-slot]")!).opacity;
  const first = read(); requestAnimationFrame(() => requestAnimationFrame(() => resolve(read() === first && document.getAnimations().length === 0)));
}));
/** React has taken over the element: scrolls made before that are not heard by anyone. */
const interactive = (page: Page, selector: string) => page.waitForFunction((at) => Object.keys(document.querySelector(at) ?? {}).some((key) => key.startsWith("__reactProps")), selector);
const bottom = async (page: Page) => (await pills(page).boundingBox())!.y + (await pills(page).boundingBox())!.height;

/** The shared down-then-up check: tab bar away and back, pill row down by the tab bar's height and back, the top bar in place throughout. */
async function downAndUp(page: Page, header: string, name: string, pinned: boolean, distance = 600) {
  await shown(page);
  await expect(tabs(page)).toBeInViewport();
  // The unified ministry menu has no floating page pill row: the tab bar alone slides away and back (the free app and the earlier menu keep the pill row).
  const rowed = (await pills(page).count()) > 0;
  const before = rowed ? await bottom(page) : 0, top = (await page.locator(header).boundingBox())!.y;
  if (shots) await page.screenshot({ path: `${shots}/${name}-1-top.png` });
  await wheel(page, distance);
  await hidden(page);
  await settled(page);
  await expect(tabs(page)).not.toBeInViewport();
  if (rowed) {
    await expect(pills(page)).toBeInViewport();
    // The pill row lands where the tab bar was: down by the tab bar (44px) plus the dock gap (8px).
    await expect.poll(async () => Math.round((await bottom(page)) - before)).toBe(52);
  }
  // The top bar is not moved by this: pinned in the ministry shell, scrolling with the page in the free app as before.
  if (pinned) await expect(page.locator(header)).toBeInViewport();
  expect(await page.locator(header).evaluate((node) => [getComputedStyle(node).transform, getComputedStyle(node).opacity])).toEqual(["none", "1"]);
  if (shots) await page.screenshot({ path: `${shots}/${name}-2-scrolled-down.png` });
  await wheel(page, -Math.min(200, distance / 2));
  await shown(page);
  await settled(page);
  await expect(tabs(page)).toBeInViewport();
  if (rowed) await expect.poll(async () => Math.round(await bottom(page))).toBe(Math.round(before));
  if (shots) await page.screenshot({ path: `${shots}/${name}-3-scrolled-up.png` });
  // Back at the top the header never moved (the page's own top controls only hide when they opt in).
  await revealPhoneTabs(page);
  expect((await page.locator(header).boundingBox())!.y).toBe(top);
}

test("phones hide the tab bar on scroll down and show it on scroll up; desktop unchanged", async ({ page, browser }) => {
  test.setTimeout(300_000);
  if (shots) await mkdir(shots, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const email = await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  for (let index = 0; index < 45; index++) {
    expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name: `Synthetic Person ${String(index).padStart(2, "0")}`, email: `scroll-${index}@example.test`, notes: "" } })).status()).toBe(201);
  }
  // Screenshots at deviceScaleFactor 2 in a second context with the same sign-in; the checks run in it too.
  const context = await browser.newContext({ storageState: await page.context().storageState(), viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: false });
  const phone = await context.newPage();
  const errors: string[] = [];
  phone.on("pageerror", (error) => errors.push(error.message));

  // Ministry: People, a long list that scrolls inside #main-content. The movement uses transform and opacity over 200ms.
  await phone.goto(`/workspaces/${tenant}/crm/people`);
  await expect(phone.getByRole("list", { name: "People" }).getByRole("listitem")).toHaveCount(20);
  expect(await phone.locator("[data-phone-dock]").evaluate((dock) => getComputedStyle(dock).transitionDuration)).toContain("0.2s");
  await interactive(phone, "[data-phone-dock]");
  await downAndUp(phone, "[data-shell-header]", "ministry-people-390", true);

  // The last row is reachable at the end of the list. The bar stays away there (founder, 22 Dec), and the content still keeps the dock's space
  // free, so the last row is clear of the bar when a scroll up brings it back.
  const dockTop = (await phone.locator("[data-phone-dock]").boundingBox())!.y;
  await wheel(phone, 20000);
  await expect.poll(() => phone.locator("#main-content").evaluate((main) => Math.round(main.scrollHeight - main.clientHeight - main.scrollTop))).toBe(0);
  await hidden(phone);
  await settled(phone);
  const last = await phone.getByRole("list", { name: "People" }).getByRole("listitem").last().boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(dockTop);

  // A tapped page pill keeps focus in the dock across the navigation, and the bar still hides on the next page (only keyboard focus pins it).
  await revealPhoneTabs(phone);
  // With the unified menu the section's other pages are the screen title's dropdown (no dock row), so there is no focus held in the dock.
  if (unifiedNavOn) await openTab(phone, "Organizations"); else await pills(phone).getByRole("link", { name: "Organizations" }).click();
  await expect(phone).toHaveURL(/\/crm\/companies/);
  if (unifiedNavOn) await openTab(phone, "People"); else await pills(phone).getByRole("link", { name: "People" }).click();
  await expect(phone).toHaveURL(/\/crm\/people/);
  await expect(phone.getByRole("list", { name: "People" }).getByRole("listitem")).toHaveCount(20);
  if (!unifiedNavOn) expect(await phone.evaluate(() => !!document.activeElement?.closest("[data-phone-dock]"))).toBe(true);
  await settled(phone);
  await wheel(phone, 600);
  await hidden(phone);
  await expect(tabs(phone)).not.toBeInViewport();

  // Keyboard users: Tab moving focus into the dock shows the tab bar again.
  await phone.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await wheel(phone, 200);
  await hidden(phone);
  for (let press = 0; press < 150 && !(await phone.evaluate(() => !!document.activeElement?.closest("[data-phone-dock]"))); press++) await phone.keyboard.press("Tab");
  expect(await phone.evaluate(() => document.activeElement?.matches("[data-phone-dock] :focus-visible") ?? false)).toBe(true);
  await shown(phone);
  await expect(tabs(phone)).toBeInViewport();
  await phone.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

  // A focused field (the virtual keyboard) keeps it shown while the page scrolls.
  await revealPhoneTabs(phone);
  await phone.locator("[data-shell-content] input").first().focus();
  await phone.locator("#main-content").evaluate((main) => main.scrollBy(0, 600));
  await phone.locator("#main-content").evaluate((main) => main.scrollBy(0, 200));
  await expect.poll(() => phone.locator("#main-content").evaluate((main) => main.scrollTop)).toBeGreaterThan(100);
  await shown(phone);
  await phone.locator("[data-shell-content] input").first().blur();

  // Reduced motion: no slide, the tab bar is gone at once.
  await revealPhoneTabs(phone);
  await phone.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => phone.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--chrome-duration").trim())).toBe("0ms");
  await wheel(phone, 600);
  await hidden(phone);
  expect(await phone.locator("[data-phone-tabs-slot]").evaluate((slot) => [getComputedStyle(slot).transitionDuration, getComputedStyle(slot).opacity])).toEqual(["0s", "0"]);
  await revealPhoneTabs(phone);
  await phone.emulateMedia({ reducedMotion: "no-preference" });

  // Free app: Your learning scrolls the window.
  await phone.goto("/account/learning");
  await expect(phone.locator("[data-phone-dock]")).toBeVisible();
  await interactive(phone, "[data-phone-dock]"); // also before the spacer: changing the page before React takes over is a hydration error
  // Make the page long enough to scroll (a synthetic spacer at the end of the content; nothing is saved).
  await phone.locator("main").evaluate((main) => { const spacer = document.createElement("div"); spacer.style.height = "1600px"; spacer.dataset.testSpacer = ""; main.append(spacer); });
  await downAndUp(phone, "[data-free-phone-header]", "free-learning-390", false, 160);

  // Community shell (scrolls the window): its floating bar slides away, and back on scroll up.
  const api = `/api/workspaces/${tenant}/communities`, slug = `scroll-${Date.now().toString(36)}`;
  const community = (await (await page.request.post(api, { headers: { origin }, data: { name: "Sunday Circle", slug } })).json()) as { id: string };
  let current = (await (await page.request.get(`${api}/${community.id}`)).json()) as { version: number };
  current = await (await page.request.patch(`${api}/${community.id}`, { headers: { origin }, data: { version: current.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`${api}/${community.id}/publish`, { headers: { origin }, data: { version: current.version, published: true } })).ok()).toBe(true);
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    const user = (await admin.query<{ id: string }>("select id from users where email = $1", [email])).rows[0].id;
    await admin.query("insert into community_memberships(tenant_id,community_id,user_id,role,status,joined_at) values($1,$2,$3,'member','active',now()) on conflict (tenant_id, community_id, user_id) do update set status='active'", [tenant, community.id, user]);
    await admin.query("insert into entitlements(tenant_id,user_id,resource_type,resource_id,source) values($1,$2,'community',$3,'admin_grant') on conflict do nothing", [tenant, user, community.id]);
  } finally { await admin.end(); }
  await phone.goto(`/communities/${slug}/forum`);
  const bar = phone.locator("[data-community-phone-bar]");
  await expect(bar).toBeInViewport();
  await interactive(phone, "#community-main");
  await phone.locator("#community-main").evaluate((main) => { const spacer = document.createElement("div"); spacer.style.height = "1600px"; spacer.dataset.testSpacer = ""; main.append(spacer); });
  const headerTop = (await phone.locator("[data-community-phone-header]").boundingBox())!.y;
  if (shots) await phone.screenshot({ path: `${shots}/community-forum-390-1-top.png` });
  await wheel(phone, 160);
  await hidden(phone);
  await expect(bar).not.toBeInViewport();
  // Its + leaves with it (a member who may post has one).
  if (await phone.locator("[data-dock-create]").count()) await expect(phone.locator("[data-dock-create]")).not.toBeInViewport();
  expect(await phone.locator("[data-community-phone-header]").evaluate((node) => getComputedStyle(node).transform)).toBe("none");
  if (shots) await phone.screenshot({ path: `${shots}/community-forum-390-2-scrolled-down.png` });
  await wheel(phone, -80);
  await shown(phone);
  await expect(bar).toBeInViewport();
  if (shots) await phone.screenshot({ path: `${shots}/community-forum-390-3-scrolled-up.png` });
  await phone.evaluate(() => window.scrollTo(0, 0));
  expect((await phone.locator("[data-community-phone-header]").boundingBox())!.y).toBe(headerTop);

  // Desktop 1440: nothing hides.
  await phone.setViewportSize({ width: 1440, height: 900 });
  await phone.goto(`/workspaces/${tenant}/crm/people`);
  await expect.poll(() => phone.getByRole("row").count()).toBeGreaterThanOrEqual(20);
  await phone.locator("#main-content").evaluate((main) => main.scrollTo(0, 400));
  await phone.locator("#main-content").evaluate((main) => main.scrollTo(0, 800));
  await expect.poll(() => phone.locator("#main-content").evaluate((main) => main.scrollTop)).toBeGreaterThan(100);
  await shown(phone);
  await expect(phone.locator("[data-phone-dock]")).toBeHidden();
  await expect(phone.locator("[data-shell-header]")).toBeInViewport();
  if (shots) await phone.screenshot({ path: `${shots}/desktop-people-1440-scrolled.png` });
  expect(errors).toEqual([]);
  await context.close();
});
