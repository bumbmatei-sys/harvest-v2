import { openAccountMenu } from "./helpers/account-menu";
import { mkdir } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";
import { smallTouchTargets } from "./helpers/touch-targets";

// Harvest Mobile M10 (partial, founder approval 11 Dec 2026): the personal Home on phones (your communities, the four quick actions, continue
// learning, notifications; FA-8 reorders it and drops Purchases, see fa8-free-home-phone.spec.ts) and the full-screen account menu. Desktop keeps the welcome page. Synthetic data only.
const expect = base.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.M10_SHOTS ?? "docs/screenshots/m10-personal-home";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

async function scheme(page: Page, value: "light" | "dark") {
  await page.emulateMedia({ colorScheme: value, reducedMotion: "reduce" });
  await page.evaluate((v) => { const root = document.documentElement; root.dataset.theme = v; root.classList.toggle("dark", v === "dark"); }, value);
}
/** Visible text under 12px (the Phase 0 audit's text check), as "TAG text size" lines. */
const smallText = (page: Page) => page.evaluate(() => {
  const found: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent?.trim(), parent = node.parentElement;
    if (!text || !parent || ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(parent.tagName)) continue;
    const size = parseFloat(getComputedStyle(parent).fontSize), box = parent.getBoundingClientRect();
    if (size >= 11.95 || box.width <= 1 || box.height <= 1 || box.right <= 0 || box.left >= innerWidth) continue;
    if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    found.push(`${parent.tagName} "${text.slice(0, 24)}" ${size}px`);
  }
  return found;
});
/**
 * The Phase 0 audit's checks for the touched pages (axe, no sideways scroll, every visible control 44px tall through the shared helper, no text under
 * 12px) at 390 and 360, light and dark, with a screenshot each.
 */
async function audit(page: Page, name: string) {
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    for (const value of ["light", "dark"] as const) {
      await scheme(page, value);
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${value}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${value} scroll`).toBe(true);
      expect(await smallTouchTargets(page, { heightOnly: true }), `${name} ${width} ${value} small targets`).toEqual([]);
      expect(await smallText(page), `${name} ${width} ${value} small text`).toEqual([]);
      // Viewport screenshots (what the phone shows), at the top and scrolled to the very end of the page and of any scrolling panel.
      await page.screenshot({ caret: "initial", path: `${shots}/${name}-${width}-${value}-top.png` });
      await page.evaluate(() => { for (const element of [document.scrollingElement!, ...document.querySelectorAll("[role=dialog] *")]) if (element.scrollHeight > element.clientHeight + 1) element.scrollTop = element.scrollHeight; });
      await settleForAxe(page);
      await page.screenshot({ caret: "initial", path: `${shots}/${name}-${width}-${value}-bottom.png` });
      await page.evaluate(() => { for (const element of [document.scrollingElement!, ...document.querySelectorAll("[role=dialog] *")]) element.scrollTop = 0; });
    }
  }
  await scheme(page, "light");
  await page.setViewportSize({ width: 390, height: 844 });
}

test("personal Home on phones: communities, quick actions, learning, notifications and the account menu; desktop unchanged", async ({ page: owner, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  await owner.setViewportSize({ width: 1440, height: 1000 });
  await signIn(owner);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const stamp = Date.now().toString(36), slug = `youth-${stamp}`, courseSlug = `walk-${stamp}`;
  const community = (await (await owner.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "Youth Group", slug } })).json()) as { id: string };
  const api = `/api/workspaces/${tenant}/communities/${community.id}`;
  let current = (await (await owner.request.get(api)).json()) as { version: number };
  current = await (await owner.request.patch(api, { headers: { origin }, data: { version: current.version, visibility: "listed", allowOpen: true } })).json();
  expect((await owner.request.post(`${api}/publish`, { headers: { origin }, data: { version: current.version, published: true } })).ok()).toBe(true);
  const news = (await (await owner.request.post(`${api}/categories`, { headers: { origin }, data: { name: "Announcements", emoji: null, hostsOnly: true } })).json()) as { id: string };
  const created = await (await owner.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "course", slug: courseSlug, title: "Walking with God", visibility: "unlisted",
    sections: [{ title: "Week one", lessons: ["Prayer", "Scripture", "Community"].map((name) => ({ title: name, body: doc(name), published: true })) }] } })).json() as { id: string; version: number };
  expect((await owner.request.put(`/api/workspaces/${tenant}/catalog/${created.id}/state`, { headers: { origin }, data: { version: created.version, state: "published" } })).status()).toBe(200);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), member = await context.newPage();
  member.on("pageerror", (error) => errors.push(error.message));
  member.on("console", (message) => { if (message.type() === "error") errors.push(message.text().slice(0, 160)); });
  await signIn(member);
  expect((await member.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Ruth Example", locale: null, cityRegion: null } })).ok()).toBe(true);

  // Before anything: every section shows, empty (founder rule, 4 Dec 2026).
  await member.goto("/account/welcome");
  const home = member.locator("[data-personal-home]");
  await expect(home.locator("[data-home-empty=communities]")).toContainText("No communities yet");
  await expect(home.locator("[data-home-empty=communities]").getByRole("link", { name: "Find a community" })).toBeVisible();
  await expect(home.locator("[data-home-empty=learning]")).toContainText("No courses yet");
  if (!unifiedNavOn) await expect(home.locator("[data-home-empty=notifications]")).toHaveText("You are all caught up", { useInnerText: true });
  await audit(member, "home-empty");
  // The + is on every signed-in screen (navigation reference, 19 Dec 2026): with no community yet it still creates a reminder and a prayer.
  await expect(member.locator("[data-phone-create]")).toHaveCount(unifiedNavOn ? 1 : 0);
  await expect(member.locator("[data-phone-dock]")).not.toHaveAttribute("data-dock-row");

  // Join, enrol and finish one lesson; the host then posts an announcement.
  await member.goto(`/communities/${slug}`);
  await member.getByRole("button", { name: "Join", exact: true }).click();
  const dialog = member.getByRole("dialog", { name: "Join Youth Group" });
  await dialog.getByLabel("I confirm I am 18 or older").click();
  await dialog.getByRole("button", { name: "Join", exact: true }).click();
  await expect(member).toHaveURL(new RegExp(`/communities/${slug}/forum$`), { timeout: 90_000 });
  expect((await member.request.post(`/api/catalog/${courseSlug}/enrolment`, { headers: { origin } })).status()).toBe(200);
  const { lessons } = await (await member.request.get(`/api/catalog/${courseSlug}/content`)).json() as { lessons: { id: string }[] };
  expect((await member.request.put(`/api/catalog/${courseSlug}/lessons/${lessons[0].id}/progress`, { headers: { origin }, data: { completed: true } })).status()).toBe(200);
  expect((await owner.request.post(`/api/communities/${slug}/posts`, { headers: { origin }, data: { categoryId: news.id, title: "Camp registration is open", body: doc("Sign up this week"),
    videoUrl: null, coverFileId: null, attachmentIds: [], commentsOff: false, likesOff: false } })).ok()).toBe(true);

  await member.goto("/account/welcome");
  // The unified Home is the new body (UI rework R2, r2-personal-home.spec.ts): its communities and learning groups hold the same real links.
  if (unifiedNavOn) {
    await expect(home.locator('[data-home-group="myCommunities"]').getByRole("link", { name: /Youth Group/ })).toHaveAttribute("href", `/communities/${slug}/forum`);
    await expect(home.locator("[data-home-continue]")).toHaveAttribute("href", `/courses/${courseSlug}/learn?lesson=${lessons[1].id}`);
  } else {
    // Your communities: one tile, opening the community.
    await expect(home.locator("[data-home-communities] a:not([data-home-join])")).toHaveAttribute("href", `/communities/${slug}/forum`);
    await expect(home.locator("[data-home-communities] a:not([data-home-join])")).toContainText("Youth Group");
    await expect(home.getByRole("link", { name: "See all", exact: true }).first()).toHaveAttribute("href", "/account/communities");
    // The four quick actions (fixed default set), as the prototype's pill buttons since FA-8 (fa8-free-home-phone.spec.ts).
    const quick = home.locator("[data-personal-quick] a");
    await expect(quick).toHaveText(["Notes", "Saved", "Learning", "Discover"]);
    expect(await quick.evaluateAll((links) => links.map((link) => link.getAttribute("href")))).toEqual(["/account/notes", "/account/saved", "/account/learning", "/discover"]);
    expect((await quick.first().boundingBox())!.height).toBe(44);
    // Continue learning: the course with its next lesson.
    const learning = home.locator("[data-slot=learning-path]");
    await expect(learning.getByRole("link")).toHaveAttribute("href", `/courses/${courseSlug}/learn?lesson=${lessons[1].id}`);
    await expect(learning.getByText("1 of 3 lessons completed")).toBeVisible();
    // Notifications: the community's announcement, opening the post.
    const notice = home.locator("[data-personal-notifications] a").first();
    await expect(notice).toContainText("Youth Group");
    await expect(notice).toHaveAttribute("href", new RegExp(`^/communities/${slug}/`));
  }
  // Desktop's welcome content is not drawn on a phone; its title stays for screen readers.
  await expect(member.getByRole("link", { name: "Manage my profile" })).toBeHidden();
  await expect(member.getByRole("heading", { name: "Home", exact: true, level: 1 })).toHaveClass(/sr-only/);
  await audit(member, "home");
  // The app shell, not a guest page: no public footer line, and the Overview pages (Activity since FA-8).
  await expect(member.getByText("Resources are free. No signup required.")).toHaveCount(0);
  await expect(member.locator("[data-phone-dock]").getByRole("navigation", { name: "Main menu" }).getByRole("link")).toHaveCount(3); // Home, Discover and Connect; the fourth button opens the grid
  // The + stays on Home (navigation reference, 19 Dec 2026); the earlier menu has none here. The last block still clears the dock below.
  await expect(member.locator("[data-phone-create]")).toHaveCount(unifiedNavOn ? 1 : 0);
  await expect(member.locator("[data-phone-dock]")).not.toHaveAttribute("data-dock-row");
  // The dock stays pinned to the bottom of the screen while the page scrolls, and the last block clears it at the bottom.
  for (const value of ["light", "dark"] as const) {
    await scheme(member, value);
    await member.evaluate(() => window.scrollTo(0, 0));
    await settleForAxe(member);
    await member.screenshot({ caret: "initial", path: `${shots}/home-390-${value}-viewport.png` });
    await member.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await settleForAxe(member);
    const layout = await member.evaluate(() => {
      const dock = document.querySelector("[data-phone-dock]")!.getBoundingClientRect();
      const blocks = [...document.querySelectorAll("[data-personal-home] [data-home-block]")];
      return { dockBottom: dock.bottom, dockTop: dock.top, lastBottom: blocks.at(-1)!.getBoundingClientRect().bottom, height: innerHeight,
        scrolled: scrollY > 0, position: getComputedStyle(document.querySelector("[data-phone-dock]")!).position };
    });
    expect(layout.position, `dock ${value}`).toBe("fixed");
    expect(Math.abs(layout.dockBottom - layout.height), `dock pinned ${value}`).toBeLessThan(24);
    expect(layout.lastBottom, `last block clears the dock ${value}`).toBeLessThanOrEqual(layout.dockTop);
    await member.screenshot({ caret: "initial", path: `${shots}/home-390-${value}-bottom.png` });
  }
  await scheme(member, "light");
  await member.evaluate(() => window.scrollTo(0, 0));

  // The personal Home shows a plain title on the left and one picture on the right; it opens the one "Your account" sheet: the person, their ministries and the short list.
  const menu = await openAccountMenu(member);
  await expect(member.locator("[data-free-phone-header] [data-phone-account] [data-free-account]")).toHaveCount(1);
  await expect(member.locator("[data-free-phone-header] [data-phone-identity] [data-online]")).toHaveCount(0);
  await expect(menu.locator("[data-account-identity]")).toContainText("@");
  await expect(menu.locator("[data-account-identity]")).toHaveAttribute("href", "/account/welcome");
  await expect(menu.getByRole("link", { name: /Start a ministry/ })).toContainText("Set up a ministry");
  // Home has its own buttons for these two, and the ministries are already listed.
  for (const name of ["Switch ministry", "Customize Home", "Notifications"]) await expect(menu.getByRole("button", { name: new RegExp(`^${name}`) })).toHaveCount(0);
  for (const name of ["Settings", "Help and support", "Sign out"]) await expect(menu.getByRole("button", { name: new RegExp(`^${name}`) }).or(menu.getByRole("link", { name: new RegExp(`^${name}`) }))).toBeVisible();
  await audit(member, "account-menu");
  // Nothing of the old list is lost: Settings holds these.
  await menu.getByRole("button", { name: /^Settings/ }).click();
  const settings = member.getByRole("dialog", { name: "Settings", exact: true });
  await expect(settings).toBeVisible();
  for (const id of ["profile", "appearance", "notifications", "purchases", "privacy", "help", "delete-account"]) await expect(settings.locator(`[data-settings-row="${id}"]`), id).toBeVisible();
  await expect(settings.locator('[data-settings-row="delete-account"]')).toHaveAttribute("href", "/account/delete");
  // While the list of ministries fails, the switcher says so and claims nothing about having none; Try again reads it.
  const before = errors.length;
  await member.route("**/api/workspaces", (route) => route.fulfill({ status: 500, json: { error: "synthetic" } }));
  await member.goto("/account/welcome");
  const failing = await openAccountMenu(member);
  await expect(failing.getByRole("alert")).toHaveText("Could not load your ministries.");
  await expect(failing.getByRole("link", { name: /Start a ministry/ })).toHaveCount(0);
  await member.unroute("**/api/workspaces");
  // The browser logs the one failure made here; it is the only new entry, and it is taken out again.
  expect(errors.splice(before)).toEqual([expect.stringContaining("500 (Internal Server Error)")]);
  await failing.getByRole("button", { name: "Try again" }).click();
  await expect(failing.getByRole("link", { name: /Start a ministry/ })).toBeVisible();
  await member.keyboard.press("Escape");
  // Another personal page shows its title on the left and keeps the picture on the right: the same sheet, with Customize Home and Notifications.
  await member.goto("/account/notes");
  const elsewhere = await openAccountMenu(member);
  await expect(elsewhere.getByRole("link", { name: /Start a ministry/ })).toBeVisible();
  for (const name of ["Settings", "Customize Home", "Notifications"]) await expect(elsewhere.getByRole("button", { name: new RegExp(`^${name}`) })).toBeVisible();
  await member.keyboard.press("Escape");
  await expect(member.getByText("Resources are free. No signup required.")).toHaveCount(0);

  // Purchases: the person's course as a phone row (FA-4: a native full screen; desktop keeps the shared Purchased view's cards).
  await member.goto("/account/purchases");
  await expect(member.locator("[data-purchase-row=course]")).toContainText("Walking with God");
  await audit(member, "purchases");
  await expect(member.getByText("Resources are free. No signup required.")).toHaveCount(0);

  // Every other page of the free app's phone shell: no guest footer, the dock pinned to the bottom, and the end of the page clear of it.
  // The profile is a native full screen with no dock since FA-4 (fa4-free-account-phone.spec.ts).
  for (const path of ["/account/learning", "/account/notes", "/account/communities", "/discover", "/coming-soon/bible"]) {
    await member.goto(path);
    await expect(member.getByText("Resources are free. No signup required."), path).toHaveCount(0);
    const name = path.slice(1).replaceAll("/", "-");
    for (const value of ["light", "dark"] as const) {
      await scheme(member, value);
      await member.evaluate(() => window.scrollTo(0, 0));
      await settleForAxe(member);
      await member.screenshot({ caret: "initial", path: `${shots}/shell-${name}-390-${value}-top.png` });
      await member.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await settleForAxe(member);
      const layout = await member.evaluate(() => {
        const dock = document.querySelector("[data-phone-dock]")?.getBoundingClientRect(), main = document.querySelector("main")!;
        const last = [...main.querySelectorAll("*")].filter((node) => node.getBoundingClientRect().height > 0).reduce((max, node) => Math.max(max, node.getBoundingClientRect().bottom), 0);
        return { dockTop: dock?.top ?? innerHeight, dockBottom: dock?.bottom ?? innerHeight, last, height: innerHeight };
      });
      expect(Math.abs(layout.dockBottom - layout.height), `${path} dock pinned ${value}`).toBeLessThan(24);
      expect(layout.last, `${path} content clears the dock ${value}`).toBeLessThanOrEqual(layout.dockTop + 1);
      await member.screenshot({ caret: "initial", path: `${shots}/shell-${name}-390-${value}-bottom.png` });
    }
    await scheme(member, "light");
  }

  // Desktop 1440 (founder, 22 Dec 2026): the same Home inside the member shell, with the sidebar; no page of buttons.
  await member.setViewportSize({ width: 1440, height: 1000 });
  await member.goto("/account/welcome");
  await expect(member.getByRole("heading", { name: "Home", exact: true, level: 1 })).toHaveCount(1);
  if (unifiedNavOn) {
    await expect(member.locator("[data-personal-home-body]")).toBeVisible();
    await expect(member.locator('[data-slot="sidebar"]').getByRole("link", { name: "Profile", exact: true })).toBeVisible();
  } else {
    await expect(member.getByRole("link", { name: "Manage my profile" })).toBeVisible();
    await expect(member.locator("[data-personal-home]")).toBeHidden();
  }
  await member.screenshot({ caret: "initial", path: `${shots}/desktop-1440.png`, fullPage: true });
  await context.close();
  expect(errors).toEqual([]);
});
