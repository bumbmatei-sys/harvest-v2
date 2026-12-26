import { openAccountMenu } from "./helpers/account-menu";
import { mkdir } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { unifiedNavOn } from "./helpers/unified-nav";
import { smallTouchTargets } from "./helpers/touch-targets";

// FA-4 (founder approval 11–12 Dec 2026): the free app's account screens as native phone screens: profile, Preferences, Appearance, Notifications,
// Saved items, Help and Purchases. Desktop 1440 keeps the existing pages. Synthetic data only.
const expect = base.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.FA4_SHOTS ?? "docs/screenshots/fa4-free-account";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

async function scheme(page: Page, value: "light" | "dark") {
  await page.emulateMedia({ colorScheme: value, reducedMotion: "reduce" });
  await page.evaluate((v) => { const root = document.documentElement; root.dataset.theme = v; root.classList.toggle("dark", v === "dark"); }, value);
}
// Screenshots keep the caret as it is: hiding it injects a style into inputs that have not hydrated yet, which React then reports as a mismatch.
/** axe, no sideways scroll, every visible control 44px tall, at 390 and 360 in light and dark, with a viewport screenshot each. */
async function audit(page: Page, name: string, /** Cards that are the tap area of a visually hidden radio (the Appearance picker). */ cards?: string) {
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    for (const value of ["light", "dark"] as const) {
      await scheme(page, value);
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${value}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${value} scroll`).toBe(true);
      const small = await smallTouchTargets(page, { heightOnly: true });
      expect(cards ? small.filter((line) => !/^BUTTON\s+2x2$/.test(line)) : small, `${name} ${width} ${value} small targets`).toEqual([]);
      if (cards) {
        const heights = await page.locator(cards).evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height));
        expect(heights.length, `${name} ${width} ${value} cards`).toBeGreaterThan(0);
        expect(Math.min(...heights), `${name} ${width} ${value} smallest card`).toBeGreaterThanOrEqual(44);
      }
      await page.screenshot({ caret: "initial", path: `${shots}/${name}-${width}-${value}.png` });
    }
  }
  await scheme(page, "light");
  await page.setViewportSize({ width: 390, height: 844 });
}
/** A native phone screen: the back bar at the top, no free app top pill, no dock, no public brand header. */
async function nativeScreen(page: Page, title: string) {
  const bar = page.getByTestId("account-phone-header");
  await expect(bar).toBeVisible();
  await expect(bar).toContainText(title);
  await expect(bar.getByRole("button", { name: "Back" })).toBeVisible();
  await expect(page.locator("[data-free-phone-header]")).toHaveCount(0);
  await expect(page.locator("[data-phone-dock]")).toHaveCount(0);
  await expect(page.locator("header").first()).toBeHidden();
  await expect(page.getByRole("heading", { name: title, level: 1 })).toHaveClass(/sr-only/);
}

test("free app account screens on phones: profile, preferences, appearance, notifications, saved, help, purchases; desktop unchanged", async ({ page: owner, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [], admin = await discoverAdmin();
  await owner.setViewportSize({ width: 1440, height: 1000 });
  await signIn(owner);
  const send = async (method: "post" | "put" | "patch", path: string, data: unknown) => {
    const response = await owner.request[method](path, { headers: { origin }, data });
    expect(response.status(), `${method} ${path}`).toBeLessThan(300);
    return (await response.json()) as { id: string; version: number; tenantId?: string };
  };
  const tenant = (await send("post", "/api/workspaces", { name: "Grace Church", audience: "church" })).tenantId!;
  const stamp = Date.now().toString(36), slug = `youth-${stamp}`, courseSlug = `walk-${stamp}`;
  const community = await send("post", `/api/workspaces/${tenant}/communities`, { name: "Youth Group", slug });
  const api = `/api/workspaces/${tenant}/communities/${community.id}`;
  let current = (await (await owner.request.get(api)).json()) as { version: number };
  current = await send("patch", api, { version: current.version, visibility: "listed", allowOpen: true });
  await send("post", `${api}/publish`, { version: current.version, published: true });
  const news = await send("post", `${api}/categories`, { name: "Announcements", emoji: null, hostsOnly: true });
  const created = await send("post", `/api/workspaces/${tenant}/catalog`, { kind: "course", slug: courseSlug, title: "Walking with God through every season of a long and faithful life", summary: "Three short lessons.", visibility: "listed",
    sections: [{ title: "Week one", lessons: ["Prayer", "Scripture", "Community"].map((name) => ({ title: name, body: doc(name), published: true })) }] });
  await send("put", `/api/workspaces/${tenant}/catalog/${created.id}/state`, { version: created.version, state: "published" });
  // The course is listed in Discover (owner opt-in, then the reviewer's approval), so the member can save it.
  const listings = await (await owner.request.get(`/api/workspaces/${tenant}/discover/listings`)).json() as { items: { id: string; version: number }[] };
  await send("patch", `/api/workspaces/${tenant}/discover/listings/course/${created.id}`, { version: listings.items.find((item) => item.id === created.id)?.version ?? 0, optIn: true, category: "service", language: "en" });
  await admin.decide("course", created.id, "approve");
  await admin.end();

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" }), member = await context.newPage();
  member.on("pageerror", (error) => errors.push(error.message));
  member.on("console", (message) => { if (message.type() === "error") errors.push(message.text().slice(0, 160)); });
  await signIn(member);
  expect((await member.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Ruth Example", locale: null, cityRegion: null } })).ok()).toBe(true);
  await member.goto(`/communities/${slug}`);
  await member.getByRole("button", { name: "Join", exact: true }).click();
  const join = member.getByRole("dialog", { name: "Join Youth Group" });
  await join.getByLabel("I confirm I am 18 or older").click();
  await join.getByRole("button", { name: "Join", exact: true }).click();
  await expect(member).toHaveURL(new RegExp(`/communities/${slug}/forum$`), { timeout: 90_000 });
  expect((await member.request.post(`/api/catalog/${courseSlug}/enrolment`, { headers: { origin } })).status()).toBe(200);
  expect((await member.request.post("/api/discover/saves", { headers: { origin }, data: { type: "course", id: created.id } })).ok()).toBe(true);
  // One finished lesson makes the course "in progress", so Saved offers to continue it.
  const lessons = ((await (await member.request.get(`/api/catalog/${courseSlug}/content`)).json()) as { lessons: { id: string }[] }).lessons;
  expect((await member.request.put(`/api/catalog/${courseSlug}/lessons/${lessons[0].id}/progress`, { headers: { origin }, data: { completed: true } })).status()).toBe(200);
  for (const title of ["Camp registration is open", "Bring a friend on Sunday"]) await send("post", `/api/communities/${slug}/posts`, { categoryId: news.id, title, body: doc(title),
    videoUrl: null, coverFileId: null, attachmentIds: [], commentsOff: false, likesOff: false });

  // Your profile: back bar, initials and email, compact fields, a full-width Save pill at the bottom; validation as before.
  await member.goto("/account/profile");
  await nativeScreen(member, "Profile");
  await expect(member.locator("[data-account-profile-card]")).toContainText("Ruth Example");
  // No Save button: the profile saves by itself and says "Changes saved".
  await expect(member.getByRole("button", { name: "Save profile", exact: true })).toHaveCount(0);
  await expect(member.getByRole("heading", { name: "Your data" })).toBeHidden();
  await member.getByLabel("Name", { exact: true }).fill("");
  await member.getByLabel("Name", { exact: true }).fill("Ruth Adams");
  await member.getByLabel("City (optional)", { exact: true }).fill("Lyon");
  await expect(member.getByText("Changes saved", { exact: true })).toBeVisible();
  expect((await (await member.request.get("/api/account/profile")).json()).cityRegion).toBe("Lyon");
  await audit(member, "profile");

  // The profile has no links card of its own any more: Preferences, Saved items and Help open from the account menu (free app follow-ups, 12 Dec 2026).
  await expect(member.locator("[data-account-screen=profile]").getByRole("link", { name: "Preferences" })).toHaveCount(0);
  await member.goto("/account/welcome");
  const menu = await openAccountMenu(member);
  await expect(menu.getByRole("link", { name: /^Help and support/ })).toHaveAttribute("href", "/account/help");

  // Settings: the same pop-up as the ministry app, with the person's own rows.
  await menu.getByRole("button", { name: /^Settings/ }).click();
  const settings = member.getByRole("dialog", { name: "Settings", exact: true });
  await expect(settings).toBeVisible();
  await expect(member).toHaveURL(/[?&]settings=home/);
  for (const id of ["profile", "account", "appearance", "notifications", "privacy", "security", "personal-data", "ministries", "purchases", "help", "sign-out", "delete-account"])
    await expect(settings.locator(`[data-settings-row="${id}"]`), id).toBeVisible();
  await expect(settings.locator('[data-settings-row="delete-account"]')).toHaveAttribute("href", "/account/delete");
  await audit(member, "settings");
  // Nothing of the old Preferences list is lost: Free resources is in Help.
  await settings.locator('[data-settings-row="help"]').click();
  await expect(settings.getByRole("link", { name: /^Free resources/ })).toHaveAttribute("href", "/resources/start");
  await settings.getByTestId("settings-back-bar").getByRole("button").first().click();
  await expect(member).toHaveURL(/[?&]settings=home/);
  // Appearance opens inside the pop-up and Back returns to the list.
  await settings.locator('[data-settings-row="appearance"]').click();
  await expect(member).toHaveURL(/[?&]settings=appearance/);
  await audit(member, "appearance", ".st-mode, .st-theme");
  await settings.getByTestId("settings-back-bar").getByRole("button").first().click();
  await expect(member).toHaveURL(/[?&]settings=home/);
  await settings.getByTestId("settings-top-bar").getByRole("button", { name: "Close", exact: true }).click();
  await expect(settings).toHaveCount(0);

  // Notifications: All and Unread, the unread count, Mark all read through each community's read route.
  await member.goto("/account/notifications");
  await nativeScreen(member, "Notifications");
  const screen = member.locator("[data-notifications-screen]");
  await expect(screen.locator("[data-personal-notifications] a")).toHaveCount(2);
  await expect(screen.locator("[data-notifications-unread]")).toHaveText("2 unread");
  await audit(member, "notifications");
  await screen.getByRole("button", { name: "Unread", exact: true }).click();
  await expect(screen.getByRole("button", { name: "Unread", exact: true })).toHaveAttribute("aria-pressed", "true");
  await screen.getByRole("button", { name: "Mark all as read" }).click();
  await expect(screen.locator("[data-notifications-unread]")).toHaveText("Nothing unread");
  await expect(screen.getByText("Nothing unread", { exact: true }).last()).toBeVisible();
  await screen.getByRole("button", { name: "All", exact: true }).click();
  await expect(screen.locator("[data-personal-notifications] a")).toHaveCount(2);
  await member.reload();
  await expect(screen.locator("[data-notifications-unread]")).toHaveText("Nothing unread");
  // The personal Home's Notifications heading now opens this screen.
  await member.goto("/account/welcome");
  // The unified Home has no Notifications block or bell in its body (UI rework R2); the shell header's bell is R1's.
  if (!unifiedNavOn) await expect(member.locator("[data-personal-home] [data-home-block=notifications]").getByRole("link", { name: "See all" })).toHaveAttribute("href", "/account/notifications");

  // Saved (navigation reference): the tool screen with the person's title, the saved course as a row, its sheet removes the bookmark.
  await member.goto("/account/saved");
  await expect(member.locator("[data-free-phone-header] [data-phone-destination]")).toHaveText("Saved");
  await expect(member.locator("[data-phone-dock]")).toBeVisible();
  const saved = member.locator("[data-saved-phone]");
  const courseRow = saved.locator('[data-saved-row="course"]');
  await expect(courseRow).toContainText("Walking with God");
  await saved.locator("[data-phone-more]").click();
  await expect(member.getByRole("dialog").getByRole("link", { name: "Notes" })).toHaveAttribute("href", "/account/notes");
  await member.keyboard.press("Escape");
  // The course to continue keeps its own bookmark row, so it can still be removed and is counted.
  await expect(saved.locator("[data-saved-resume]")).toContainText("Walking with God");
  await expect(saved.getByRole("button", { name: "Saved · 1" })).toBeVisible();
  await audit(member, "saved");
  for (const value of ["light", "dark"] as const) {
    await scheme(member, value);
    await member.screenshot({ caret: "initial", path: `audit-shots/saved-resume-390-${value}.png` });
  }
  await scheme(member, "light");
  await courseRow.click();
  const sheet = member.locator("[data-saved-detail]");
  await expect(sheet.getByRole("link", { name: "Open" })).toHaveAttribute("href", new RegExp(courseSlug));
  await Promise.all([member.waitForResponse((r) => r.url().endsWith("/api/discover/saves") && r.request().method() === "DELETE" && r.ok()), sheet.getByRole("button", { name: "Remove from Saved" }).click()]);
  await expect(courseRow).toHaveCount(0);
  await member.reload();
  await expect(saved.getByText("Nothing saved yet")).toBeVisible();
  await expect(courseRow).toHaveCount(0);
  await audit(member, "saved-empty");

  // Help: expandable answers, the support address as an email link, no message form.
  await member.goto("/account/help");
  await nativeScreen(member, "Help");
  await expect(member.locator("[data-help-question]")).toHaveCount(5);
  await member.getByRole("button", { name: "Can I join more than one community?" }).click();
  await expect(member.getByText(/Join as many as you like/)).toBeVisible();
  await expect(member.locator("form")).toHaveCount(0);
  await expect(member.getByRole("link", { name: "support@example.test" })).toHaveAttribute("href", "mailto:support@example.test");
  await audit(member, "help");
  for (const value of ["light", "dark"] as const) { await scheme(member, value); await member.screenshot({ caret: "initial", path: `audit-shots/help-390-${value}.png` }); }
  await scheme(member, "light");

  // Purchases: the enrolled course as a phone row that continues the course.
  await member.goto("/account/purchases");
  await nativeScreen(member, "Purchases");
  await expect(member.locator("[data-purchase-row=course]")).toContainText("Walking with God");
  await expect(member.locator("[data-purchase-row=course] a")).toHaveAttribute("href", new RegExp(`^/courses/${courseSlug}/learn`));
  await audit(member, "purchases");

  // Back with no history inside Harvest goes to the screen's fixed parent.
  const fresh = await context.newPage();
  await fresh.goto("/account/preferences/appearance");
  // That old address opens Settings on its Appearance screen, over the profile.
  await expect(fresh).toHaveURL(/\/account\/profile\?settings=appearance$/);
  await expect(fresh.locator("[data-settings-screen=appearance]")).toBeVisible();
  await fresh.close();

  // Desktop 1440: the profile sits in the personal frame (the rail, no brand header) with its title, email, Your data and Back to your account; purchases keep the cards.
  await member.setViewportSize({ width: 1440, height: 1000 });
  await member.goto("/account/profile");
  await expect(member.locator('[data-slot="sidebar"]').getByRole("link", { name: "Profile", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(member.getByRole("heading", { name: "Profile", exact: true, level: 1 })).toBeVisible();
  await expect(member.getByTestId("account-phone-header")).toBeHidden();
  await expect(member.getByRole("heading", { name: "Your data" })).toBeVisible();
  await expect(member.getByRole("link", { name: "Back to your account" })).toBeVisible();
  await expect(member.getByRole("button", { name: "Save profile", exact: true })).toHaveCount(0);
  await member.screenshot({ caret: "initial", path: `${shots}/desktop-1440-profile.png`, fullPage: true });
  await member.goto("/account/purchases");
  await expect(member.locator("[data-slot=my-purchases]").getByRole("heading", { name: "Walking with God" })).toBeVisible();
  await expect(member.getByRole("heading", { name: "Purchases", level: 1 })).toBeVisible();
  await member.screenshot({ caret: "initial", path: `${shots}/desktop-1440-purchases.png`, fullPage: true });
  // The old Preferences address opens the pop-up over the profile page.
  await member.goto("/account/preferences");
  await expect(member).toHaveURL(/\/account\/profile\?settings=/);
  await expect(member.getByRole("dialog", { name: "Settings", exact: true })).toBeVisible();
  await member.screenshot({ caret: "initial", path: `${shots}/desktop-1440-preferences.png`, fullPage: true });
  await context.close();
  expect(errors).toEqual([]);
});
