import { openPart } from "./helpers/community-editor";
import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Browser, type Locator, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Discover screens: public /discover (search, filters, tiles, cards, quick look, report, load more), the owner's List in Discover card and My listings.
// Runs against the disposable database with the unified Discover gate open (non-production). Reviewer decisions are made through the privileged connection (they are ops functions, never a web route).
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const evidence = "docs/screenshots/discover";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const sizes = [[360, 740], [768, 1024], [1280, 900]] as const;

/** axe, no sideways scroll and 44px targets at three widths in both schemes; screenshots for the phone and the desktop widths. */
async function audit(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // The theme bootstrap reads the scheme when the page loads; set the same attributes it sets so dialogs stay open while the scheme changes.
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, scheme);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      // The webpack dev server can reload an open page after it compiles another route ("[Fast Refresh] rebuilding"); measure again after such a reload.
      for (let attempt = 0; ; attempt++) try {
        await settleForAxe(page);
        expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${scheme}`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${scheme} scroll`).toBe(true);
        break;
      } catch (error) {
        if (attempt >= 2 || !String(error).includes("Execution context was destroyed")) throw error;
        await page.waitForLoadState("load");
      }
      if (width !== 768) await page.screenshot({ path: `${evidence}/${name}-${width}-${scheme}.png`, fullPage: true });
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
  await page.setViewportSize({ width: 1280, height: 900 });
}
/** Visible buttons, links and fields of the main area reach 44px on a phone. */
async function expectTouchTargets(page: Page, scope: string) {
  await page.setViewportSize({ width: 360, height: 740 });
  const small = await smallTouchTargets(page, { scope });
  expect(small, "targets under 44px").toEqual([]);
  await page.setViewportSize({ width: 1280, height: 900 });
}
async function person(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }), page = await context.newPage();
  return { context, page, email: await signIn(page) };
}
async function hydrated(page: Page) {
  await page.waitForFunction(() => { const control = [...document.querySelectorAll("main button, main input, main select")].find((element) => element.checkVisibility()); return !!control && Object.keys(control).some((key) => key.startsWith("__reactProps")); });
}
// The filter controls can hydrate before the streamed results and their handlers.
async function hydratedLoadMore(button: Locator) {
  await expect(button).toBeVisible();
  await expect.poll(() => button.evaluate((element) => Object.keys(element).some((key) => key.startsWith("__reactProps")))).toBe(true);
}
const lesson = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Lesson" }] }] };

test("public Discover, quick look, report, filters, load more and the owner's List in Discover", async ({ page, browser }) => {
  test.setTimeout(420_000);
  await mkdir(evidence, { recursive: true });
  const errors: string[] = [], admin = await discoverAdmin();
  await admin.reset();
  page.on("pageerror", (error) => errors.push(error.message));
  const ownerEmail = await signIn(page);
  void ownerEmail;
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const suffix = Date.now().toString(36), root = `/workspaces/${tenant}`, send = async (method: "post" | "put" | "patch", path: string, data: unknown) => {
    const response = await page.request[method](path, { headers: { origin }, data });
    expect(response.status(), `${method} ${path}`).toBeLessThan(300);
    return (await response.json()) as { id: string; version: number };
  };

  // Seed: one listed community with opt-in, and one published course (no Discover record yet). A product needs an uploaded file, which the browser tests do not seed: products share the course path in the server and unit tests.
  const community = await send("post", `/api/workspaces/${tenant}/communities`, { name: "Grace Bible Study", slug: `grace-study-${suffix}` });
  const c1 = await (await page.request.get(`/api/workspaces/${tenant}/communities/${community.id}`)).json();
  const patched = await send("patch", `/api/workspaces/${tenant}/communities/${community.id}`, { version: c1.version, tagline: "Weekly study and prayer", description: "We read through one book a term.", allowOpen: true, visibility: "listed", discoverOptIn: true, rulesList: ["Be kind."] });
  await send("post", `/api/workspaces/${tenant}/communities/${community.id}/publish`, { version: patched.version, published: true });
  const course = await send("post", `/api/workspaces/${tenant}/catalog`, { kind: "course", slug: `prayer-${suffix}`, title: "Foundations of Prayer", summary: "Six weeks on how to pray.", visibility: "listed", lessons: [{ title: "One", body: lesson, published: true }] });
  await send("put", `/api/workspaces/${tenant}/catalog/${course.id}/state`, { version: course.version, state: "published" });

  // Owner: My listings and the List in Discover card.
  await page.goto(`${root}/discover/manage`);
  await expect(page.getByRole("heading", { name: "Discover", level: 1 })).toBeVisible();
  const table = page.getByRole("table", { name: "Your listings" });
  await expect(table.getByRole("row", { name: /Grace Bible Study/ })).toContainText("In review");
  await expect(table.getByRole("row", { name: /Foundations of Prayer/ })).toContainText("Not listed");
  await expect(page.getByRole("tab", { name: /Courses/ })).toContainText("1");
  // Desktop: the listings page is the "Your listings" view of the ministry's Discover (founder, 6 Dec 2026); phones keep the Browse Discover link.
  const views = page.getByRole("navigation", { name: "Discover views" });
  await expect(views.getByRole("link", { name: "Browse" })).toHaveAttribute("href", `${root}/discover`);
  await expect(views.getByRole("link", { name: "Your listings" })).toHaveAttribute("aria-current", "page");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("link", { name: "Browse Discover" })).toHaveAttribute("href", "/discover");
  // Phones: rows with the name and where it stands, under the header "Your listings"; no table of boxed cards.
  await expect(page.locator("[data-phone-destination]")).toHaveText("Your listings");
  await expect(page.locator("[data-listings-phone] li").filter({ hasText: "Foundations of Prayer" })).toContainText("Not listed");
  await expect(page.getByRole("table", { name: "Your listings" })).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 900 });
  await hydrated(page);
  await audit(page, "owner-my-listings");
  await expectTouchTargets(page, "main");
  await page.getByRole("button", { name: "Manage Foundations of Prayer" }).click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByText("List in Discover", { exact: true })).toBeVisible();
  // Not listed yet: nothing about going back to review.
  await expect(panel.getByText(/back to review/)).toHaveCount(0);
  await panel.getByLabel("Category").selectOption("prayer");
  await expect(panel.getByRole("status")).toHaveText("Saved");
  await panel.getByLabel("Language").selectOption("en");
  await expect(panel.getByRole("status")).toHaveText("Saved");
  await panel.getByRole("switch", { name: "List in Discover" }).click();
  await expect(panel.getByText("In review", { exact: true })).toBeVisible();
  await expect(panel.getByText("Waiting for review. It is not public until approved.")).toBeVisible();
  await audit(page, "owner-card");
  await page.keyboard.press("Escape");
  await expect(table.getByRole("row", { name: /Foundations of Prayer/ })).toContainText("In review");
  // A community's switch lives in its own settings: the panel points there.
  await page.getByRole("button", { name: "Manage Grace Bible Study" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Open community settings" })).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("switch", { name: "List in Discover" })).toBeDisabled();
  await page.keyboard.press("Escape");
  // In the community editor "Everyone" is the choice itself: only Category, Language and where the approval stands are left.
  await page.goto(`${root}/communities/${community.id}/edit`);
  await openPart(page, "join");
  const card = page.locator('[data-slot="list-in-discover"]');
  await expect(card.getByRole("switch")).toHaveCount(0);
  await expect(card.getByText("Waiting for approval", { exact: true })).toBeVisible();
  await card.getByLabel("Category").selectOption("bible_study");
  await expect(card.getByRole("status")).toHaveText("Saved");
  await card.getByLabel("Language").selectOption("en");
  await expect(card.getByRole("status")).toHaveText("Saved");
  await audit(page, "owner-community-card");

  // Public, signed out: nothing is listed until a reviewer approves.
  // The production build registers a service worker after the first page load; once it controls the page, page.route no longer sees the
  // page's fetches, so the stubbed Load more failure below would reach the server and succeed. This visitor never installs it.
  const visitor = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", serviceWorkers: "block" }), anon = await visitor.newPage();
  anon.on("pageerror", (error) => errors.push(error.message));
  await anon.goto("/discover");
  await expect(anon.getByRole("heading", { name: "Discover", level: 1 })).toBeVisible();
  // The empty catalog says so, unless public events of other tests are already shown above it.
  await expect(anon.getByText("Nothing listed yet").or(anon.locator("[data-discover-event-shelf]")).filter({ visible: true }).first()).toBeVisible();
  await audit(anon, "public-empty");
  await admin.decide("community", community.id, "approve");
  await admin.decide("course", course.id, "approve");
  await anon.goto("/discover");
  await expect(anon.getByRole("heading", { name: "Grace Bible Study", level: 3 })).toBeVisible();
  await expect(anon.getByRole("heading", { name: "Foundations of Prayer", level: 3 })).toBeVisible();
  await expect(anon.getByText("2 results").filter({ visible: true })).toBeVisible();
  await expect(anon.getByRole("navigation", { name: "Type" }).getByRole("link", { name: /^All/ })).toHaveAttribute("aria-current", "page");
  await hydrated(anon);
  await audit(anon, "public-results");
  await expectTouchTargets(anon, "main");
  // No identifying data leaks into the page.
  const html = await anon.content();
  expect(html).not.toContain(tenant);

  // Phone (missing-screens reference): grouped rows, no shelves.
  await anon.setViewportSize({ width: 390, height: 844 });
  const onPhone = anon.locator("[data-discover-phone]:visible");
  await expect(onPhone.locator('[data-discover-row="community"]')).toContainText("Grace Bible Study");
  await expect(onPhone.locator('[data-discover-row="course"]')).toContainText("Foundations of Prayer");
  await expect(onPhone.locator('[data-discover-row="course"]')).toContainText("Six weeks on how to pray.");
  await expect(anon.locator("[data-discover-desktop]")).toBeHidden();
  await anon.setViewportSize({ width: 1280, height: 900 });

  // Type pills, the filter button (Price, Category, Language, Sort by, applied together on Show results), search, Clear and reset; the URL carries the state.
  await anon.getByRole("navigation", { name: "Type" }).getByRole("link", { name: /^Courses/ }).click();
  await expect(anon).toHaveURL(/type=course/);
  await expect(anon.getByRole("heading", { name: "Grace Bible Study", level: 3 })).toHaveCount(0);
  await expect(anon.getByRole("heading", { name: "Foundations of Prayer", level: 3 })).toBeVisible();
  await anon.getByRole("navigation", { name: "Type" }).getByRole("link", { name: /^Products/ }).click();
  await expect(anon.getByText("No results").filter({ visible: true })).toBeVisible();
  await anon.getByRole("navigation", { name: "Type" }).getByRole("link", { name: /^Courses/ }).click();
  await expect(anon).toHaveURL(/type=course/);
  await expect(anon.getByRole("heading", { name: "Foundations of Prayer", level: 3 })).toBeVisible();
  await hydrated(anon);
  // The filter button can hydrate after the first control on the page: wait for its own handler.
  await hydratedLoadMore(anon.getByRole("button", { name: "Filter discoveries" }));
  await anon.getByRole("button", { name: "Filter discoveries" }).click();
  const sheet = anon.getByRole("dialog", { name: "Find your next thing" });
  await sheet.getByLabel("Price").selectOption("1");
  await sheet.getByLabel("Category").selectOption("prayer");
  await sheet.getByLabel("Language").selectOption("en");
  await sheet.getByLabel("Sort by").selectOption("price_asc");
  await expect(anon).not.toHaveURL(/category=/);
  await sheet.getByRole("button", { name: "Show results" }).click();
  for (const part of [/type=course/, /category=prayer/, /language=en/, /free=1/, /sort=price_asc/]) await expect(anon).toHaveURL(part);
  await expect(anon.getByRole("heading", { name: "Foundations of Prayer", level: 3 })).toBeVisible();
  await expect(anon.getByLabel("Active filters").filter({ visible: true })).toHaveText("Free · Prayer · English");
  await audit(anon, "public-filters");
  // On a phone the same button opens the bottom sheet with the applied choices.
  await anon.setViewportSize({ width: 390, height: 844 });
  await anon.locator("[data-discover-phone]:visible [data-phone-more]").click();
  await anon.getByRole("button", { name: "Filter discoveries" }).click();
  await expect(anon.locator("[data-discover-filter-sheet]")).toBeVisible();
  await expect(sheet.getByLabel("Sort by")).toHaveValue("price_asc");
  await expect(sheet.getByLabel("Category")).toHaveValue("prayer");
  await anon.keyboard.press("Escape");
  // The summary line and its Clear are 44px targets too.
  await expectTouchTargets(anon, "main");
  await anon.setViewportSize({ width: 1280, height: 900 });
  // Clear keeps the type and the sort and removes the filters.
  await anon.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(anon).not.toHaveURL(/category=|language=|free=/);
  await expect(anon).toHaveURL(/type=course&sort=price_asc|sort=price_asc.*type=course|type=course.*sort=price_asc/);
  await anon.getByRole("navigation", { name: "Type" }).getByRole("link", { name: /^All/ }).click();
  await expect(anon).not.toHaveURL(/type=/);
  await hydrated(anon);
  await anon.getByRole("searchbox", { name: "Search Discover" }).fill("zzzz nothing");
  await anon.getByRole("searchbox", { name: "Search Discover" }).press("Enter");
  await expect(anon.getByText("No results").filter({ visible: true })).toBeVisible();
  await audit(anon, "public-no-results");
  await anon.getByRole("link", { name: "Clear search" }).click();
  await expect(anon.getByRole("heading", { name: "Grace Bible Study", level: 3 })).toBeVisible();
  // An old name-sorted link opens as relevance, without an error.
  await anon.goto("/discover?sort=name");
  await expect(anon.getByRole("heading", { name: "Grace Bible Study", level: 3 })).toBeVisible();
  await hydrated(anon);
  await hydratedLoadMore(anon.getByRole("button", { name: "Filter discoveries" }));
  await anon.getByRole("button", { name: "Filter discoveries" }).click();
  await expect(sheet.getByLabel("Sort by")).toHaveValue("relevance");
  await anon.keyboard.press("Escape");
  // Saving needs an account: a visitor's bookmarks go to sign-in and come back to Discover.
  await expect(anon.getByRole("link", { name: "Sign in to see saved discoveries" })).toHaveAttribute("href", /^\/sign-in\?next=%2Fdiscover%3F.*saved%3D1/);
  await expect(anon.getByRole("link", { name: "Sign in to save Grace Bible Study" })).toHaveAttribute("href", /^\/sign-in\?next=%2Fdiscover/);
  await anon.goto("/discover?saved=1");
  await expect(anon).toHaveURL(/\/sign-in\?next=%2Fdiscover%3Fsaved%3D1/);

  // Quick look: a course has no public page; a community links to /communities/:slug.
  await anon.goto("/discover");
  await hydrated(anon);
  await anon.getByRole("button", { name: "More options for Foundations of Prayer" }).click();
  await anon.getByRole("menuitem", { name: "Quick look" }).click();
  const look = anon.getByRole("dialog");
  await expect(look.getByText("Six weeks on how to pray.")).toBeVisible();
  await expect(look.locator("dd", { hasText: "Prayer" })).toBeVisible();
  // Courses and products now have their own public page (#264).
  await expect(look.getByRole("link", { name: "Open page" })).toHaveAttribute("href", /^\/courses\//);
  await audit(anon, "public-quick-look");
  // Signed out, Report offers sign-in instead of the form.
  await look.getByRole("button", { name: "Report" }).click();
  await expect(anon.getByRole("dialog").getByRole("link", { name: "Report", exact: false }).or(anon.getByRole("dialog").getByRole("link", { name: "Sign in to report" }))).toHaveAttribute("href", /\/sign-in\?next=%2Fdiscover/);
  await audit(anon, "public-report-signed-out");
  // Close the report itself after the viewport audit and wait for its modal layer to leave.
  await anon.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  await expect(anon.locator('[data-slot="dialog-content"]')).toHaveCount(0);
  await anon.getByRole("region", { name: "All", exact: true }).getByRole("link", { name: "Grace Bible Study", exact: true }).click();
  await expect(anon).toHaveURL(new RegExp(`/communities/grace-study-${suffix}$`));

  // Signed in: report, duplicate, and a rate-limit answer.
  const member = await person(browser);
  member.page.on("pageerror", (error) => errors.push(error.message));
  await member.page.goto("/discover");
  await hydrated(member.page);
  // Save, the saved view, and unsave. A save is the person's own (server tests cover the row security).
  const saveGrace = member.page.getByRole("button", { name: "Save Grace Bible Study" });
  await Promise.all([member.page.waitForResponse((r) => r.url().endsWith("/api/discover/saves") && r.request().method() === "POST" && r.ok()), saveGrace.click()]);
  await expect(saveGrace).toHaveAttribute("aria-pressed", "true");
  await member.page.getByRole("button", { name: "Show saved discoveries" }).click();
  await expect(member.page).toHaveURL(/saved=1/);
  await expect(member.page.getByRole("heading", { name: "Grace Bible Study", level: 3 })).toBeVisible();
  await expect(member.page.getByRole("heading", { name: "Foundations of Prayer", level: 3 })).toHaveCount(0);
  await expect(member.page.getByRole("button", { name: "Show all discoveries" })).toHaveAttribute("aria-pressed", "true");
  await hydrated(member.page);
  await Promise.all([member.page.waitForResponse((r) => r.url().endsWith("/api/discover/saves") && r.request().method() === "DELETE" && r.ok()), saveGrace.click()]);
  await expect(saveGrace).toHaveAttribute("aria-pressed", "false");
  await member.page.goto("/discover?saved=1");
  await expect(member.page.getByText("No results").filter({ visible: true })).toBeVisible();
  await member.page.goto("/discover");
  await hydrated(member.page);
  await member.page.getByRole("button", { name: "More options for Grace Bible Study" }).click();
  await member.page.getByRole("menuitem", { name: "Report" }).click();
  const report = member.page.getByRole("dialog");
  await expect(report.getByRole("button", { name: "Send report" })).toBeDisabled();
  await report.getByLabel("Spam").check();
  await report.getByLabel("Note (optional)").fill("Looks like an advertisement.");
  await audit(member.page, "public-report-form");
  await report.getByRole("button", { name: "Send report" }).click();
  await expect(report.getByText("Thank you. We will review it.")).toBeVisible();
  await report.getByRole("button", { name: "Done" }).click();
  await member.page.getByRole("button", { name: "More options for Grace Bible Study" }).click();
  await member.page.getByRole("menuitem", { name: "Report" }).click();
  await member.page.getByRole("dialog").getByLabel("Misleading").check();
  await member.page.getByRole("dialog").getByRole("button", { name: "Send report" }).click();
  await expect(member.page.getByRole("dialog").getByText("You already reported this and it is still open.")).toBeVisible();
  await member.page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
  await member.page.route("**/api/discover/reports", (route) => route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: "Too many" }) }));
  await member.page.getByRole("button", { name: "More options for Foundations of Prayer" }).click();
  await member.page.getByRole("menuitem", { name: "Report" }).click();
  await member.page.getByRole("dialog").getByLabel("Other").check();
  await member.page.getByRole("dialog").getByRole("button", { name: "Send report" }).click();
  await expect(member.page.getByRole("alert").filter({ hasText: "You have sent too many reports today. Try again tomorrow." })).toBeVisible();
  await audit(member.page, "public-report-rate-limited");
  await member.context.close();

  // A material change (the owner changes the category) returns the approved course to review and hides it.
  await page.goto(`${root}/discover/manage`);
  await hydrated(page);
  await page.getByRole("button", { name: "Manage Foundations of Prayer" }).click();
  await page.getByRole("dialog").getByLabel("Category").selectOption("missions");
  await expect(page.getByRole("dialog").getByText("In review", { exact: true })).toBeVisible();
  await anon.goto("/discover");
  await expect(anon.getByRole("heading", { name: "Foundations of Prayer", level: 3 })).toHaveCount(0);
  // Rejected: the owner sees the reason and can send it for review again.
  await admin.decide("course", course.id, "reject", "Needs a clearer summary.");
  await page.reload();
  await hydrated(page);
  await page.getByRole("button", { name: "Manage Foundations of Prayer" }).click();
  await expect(page.getByRole("dialog").getByText("Not approved: Needs a clearer summary.")).toBeVisible();
  await audit(page, "owner-rejected");
  await page.getByRole("dialog").getByRole("button", { name: "Send for review again" }).click();
  await expect(page.getByRole("dialog").getByText("In review", { exact: true })).toBeVisible();
  // The reviewer approves while the panel is still open: the owner's next change is refused as stale, and Reload shows the new state.
  await admin.decide("course", course.id, "approve");
  await page.getByRole("dialog").getByRole("switch", { name: "List in Discover" }).click();
  await expect(page.getByRole("dialog").getByText("This changed elsewhere. Reload and try again.")).toBeVisible();
  await audit(page, "owner-conflict");
  await page.getByRole("dialog").getByRole("button", { name: "Reload" }).click();
  await expect(page.getByRole("dialog").getByText("Approved", { exact: true })).toBeVisible();
  // Opting out removes it at once and keeps the underlying approval for the same fields; the owner UI truthfully shows it is not listed.
  await page.getByRole("dialog").getByRole("switch", { name: "List in Discover" }).click();
  await expect(page.getByRole("dialog").getByRole("switch", { name: "List in Discover" })).not.toBeChecked();
  await expect(page.getByRole("dialog").getByText("Not listed", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog").getByText("Opted out of Discover.")).toBeVisible();
  await anon.goto("/discover");
  await expect(anon.getByRole("heading", { name: "Foundations of Prayer", level: 3 })).toHaveCount(0);

  // Load more: 26 approved courses make a second server page.
  for (let n = 1; n <= 26; n++) {
    const slug = `batch-${String(n).padStart(2, "0")}-${suffix}`;
    const item = await send("post", `/api/workspaces/${tenant}/catalog`, { kind: "course", slug, title: `Batch course ${String(n).padStart(2, "0")}`, summary: "Part of a set.", visibility: "listed", lessons: [{ title: "One", body: lesson, published: true }] });
    await send("put", `/api/workspaces/${tenant}/catalog/${item.id}/state`, { version: item.version, state: "published" });
    const fresh = await (await page.request.get(`/api/workspaces/${tenant}/discover/listings`)).json() as { items: { id: string; version: number }[] };
    await send("patch", `/api/workspaces/${tenant}/discover/listings/course/${item.id}`, { version: fresh.items.find((entry) => entry.id === item.id)?.version ?? 0, optIn: true, category: "service", language: "en" });
    await admin.decide("course", item.id, "approve");
  }
  await anon.goto("/discover?sort=newest&type=course");
  await hydrated(anon);
  await expect(anon.getByRole("heading", { level: 3 }).filter({ hasText: "Batch course" })).toHaveCount(24);
  await expect(anon.getByText("26 results").filter({ visible: true })).toBeVisible();
  const loadMore = anon.getByRole("button", { name: "Load more" });
  await hydratedLoadMore(loadMore);
  await loadMore.click();
  await expect(anon.getByRole("heading", { level: 3 }).filter({ hasText: "Batch course" })).toHaveCount(26);
  await expect(anon.getByRole("button", { name: "Load more" })).toHaveCount(0);
  // A failed page shows a retry, not a broken grid.
  await anon.goto("/discover?sort=newest&type=course");
  await hydrated(anon);
  const isNextPage = (url: URL) => url.pathname === "/api/discover/listings" && url.searchParams.has("cursor");
  // Count the stubbed requests in the handler and wait for the visible outcome. A "response" event for a fulfilled route is not a
  // reliable signal on a production build (a service worker controls the page there), so waitForResponse could time out after the
  // stub had already answered.
  let failedPages = 0;
  await anon.route(isNextPage, (route) => { failedPages++; return route.fulfill({ status: 500, contentType: "application/json", body: "{}" }); });
  await hydratedLoadMore(loadMore);
  await loadMore.click();
  await expect(anon.getByRole("alert").filter({ hasText: "Could not load more results." })).toBeVisible();
  expect(failedPages).toBe(1);
  await expect(anon.getByRole("alert").getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(anon.getByRole("heading", { level: 3 }).filter({ hasText: "Batch course" })).toHaveCount(24);
  await audit(anon, "public-load-failed");
  await visitor.close();
  await admin.end();
  expect(errors).toEqual([]);
});
