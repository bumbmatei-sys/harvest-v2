import { mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Public catalog screens: /courses, /products, the creator page /creators/{tenant} and the owner's "Who can open this". Desktop (1280) and phone (390), light and dark,
// axe, no sideways scroll, 44px targets on a phone. Synthetic data only (@example.invalid). Screenshots go to E2E_SHOTS (default test-results/catalog-shots).
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const shots = process.env.E2E_SHOTS ?? "test-results/catalog-shots";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const sizes = [[1280, 900], [390, 844]] as const;
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const lesson = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Lesson" }] }] };
const hydrated = (page: Page) => page.waitForFunction(() => { const control = document.querySelector("main button, main input, main select, main a"); return !!control && Object.keys(control).some((key) => key.startsWith("__reactProps")); });

/** axe, no sideways scroll and a screenshot at both widths in both schemes. `after` runs once the width is set (to open a dialog again, for example). */
async function audit(page: Page, name: string, { phoneTargets = "main", after }: { phoneTargets?: string; after?: () => Promise<void> } = {}) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, scheme);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      if (after) await after();
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${scheme}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${scheme} scroll`).toBe(true);
      if (width < 1024 && scheme === "light") expect(await smallTouchTargets(page, { scope: phoneTargets }), `${name} ${width} targets under 44px`).toEqual([]);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, fullPage: true });
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
  await page.setViewportSize({ width: 1280, height: 900 });
}

test("catalog pages, creator page and the access screen", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [], admin = await discoverAdmin();
  await admin.reset();
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`, suffix = Date.now().toString(36);
  const send = async (method: "post" | "put" | "patch", path: string, data: unknown) => {
    const response = await page.request[method](path, { headers: { origin }, data });
    expect(response.status(), `${method} ${path}`).toBeLessThan(300);
    return (await response.json()) as { id: string; version: number };
  };
  const upload = async (name: string, mime: string, bytes: Buffer) => {
    const created = await (await page.request.post(`${api}/files`, { headers: { origin }, data: { name, mime, size: bytes.length, checksum: createHash("sha256").update(bytes).digest("hex"), visibility: "private" } })).json();
    expect((await page.request.put(created.upload.url, { headers: created.upload.headers, data: bytes })).ok()).toBe(true);
    expect((await page.request.post(`${api}/files/${created.file.id}/confirm`, { headers: { origin } })).status()).toBe(200);
    return created.file.id as string;
  };
  const optIn = async (type: "course" | "product", id: string) => {
    const listings = await (await page.request.get(`${api}/discover/listings`)).json() as { items: { id: string; version: number }[] };
    await send("patch", `${api}/discover/listings/${type}/${id}`, { version: listings.items.find((entry) => entry.id === id)?.version ?? 0, optIn: true, category: "discipleship", language: "en" });
    await admin.decide(type, id, "approve");
  };

  // Seed: a published ministry profile, one community, a course with a cover, a course without one, and a download.
  await send("put", `${api}/profile`, { version: 0, published: true, fields: { name: { value: "Grace Community Church", visibility: "public" }, description: { value: "A church that studies, prays and serves together.", visibility: "public" },
    tradition: { value: "Baptist", visibility: "public" }, website: { value: "https://grace.example.invalid", visibility: "public" }, email: { value: "hello@example.invalid", visibility: "public" },
    serviceTimes: { value: ["Sunday 10:00"], visibility: "public" } }, locations: [{ name: "Main campus", address1: "1 High Street", city: "Springfield", country: "United States", serviceTimes: ["Sunday 10:00"], primary: true, visibility: "public" }] });
  const community = await send("post", `${api}/communities`, { name: "Grace Bible Study", slug: `grace-study-${suffix}` });
  const c1 = await (await page.request.get(`${api}/communities/${community.id}`)).json();
  const patched = await send("patch", `${api}/communities/${community.id}`, { version: c1.version, tagline: "Weekly study and prayer", description: "We read through one book a term.", allowOpen: true, visibility: "listed", discoverOptIn: true });
  await send("post", `${api}/communities/${community.id}/publish`, { version: patched.version, published: true });
  await admin.decide("community", community.id, "approve");
  const coverId = await upload("cover.png", "image/png", png);
  const withCover = await send("post", `${api}/catalog`, { kind: "course", slug: `prayer-${suffix}`, title: "Foundations of Prayer", summary: "Six weeks on how to pray.", visibility: "public", lessons: [{ title: "One", body: lesson, published: true }] });
  await send("put", `${api}/catalog/${withCover.id}/state`, { version: withCover.version, state: "published" });
  const published = await (await page.request.get(`${api}/catalog/${withCover.id}`)).json();
  await send("put", `${api}/catalog/${withCover.id}/publication`, { version: published.version, coverFileId: coverId });
  await optIn("course", withCover.id);
  const plain = await send("post", `${api}/catalog`, { kind: "course", slug: `scripture-${suffix}`, title: "Reading Scripture", summary: "A short course.", visibility: "public", lessons: [{ title: "One", body: lesson, published: true }] });
  await send("put", `${api}/catalog/${plain.id}/state`, { version: plain.version, state: "published" });
  await optIn("course", plain.id);
  const guide = await upload("welcome-guide.txt", "text/plain", Buffer.from("Welcome guide\n".repeat(40)));
  const download = await send("post", `${api}/catalog`, { kind: "download", slug: `welcome-guide-${suffix}`, title: "Welcome guide", summary: "A printable guide for visitors.", visibility: "public", fileIds: [guide] });
  await send("put", `${api}/catalog/${download.id}/state`, { version: download.version, state: "published" });
  await optIn("product", download.id);

  const visitor = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" })).newPage();
  visitor.on("pageerror", (error) => errors.push(error.message));

  // /courses: its own page and pills, a cover on the card that has one (the initials band on the other), the sort select and the list or grid switch.
  await visitor.goto("/courses");
  await hydrated(visitor);
  await expect(visitor.getByRole("heading", { name: "Courses", level: 1 })).toBeVisible();
  await expect(visitor.getByRole("heading", { name: "Foundations of Prayer", level: 3 })).toBeVisible();
  await expect(visitor.getByRole("heading", { name: "Reading Scripture", level: 3 })).toBeVisible();
  await expect(visitor.getByRole("heading", { name: "Welcome guide" })).toHaveCount(0);
  await expect(visitor.locator("[data-discover-desktop] img[data-listing-cover]")).toHaveCount(1);
  await expect(visitor.getByRole("navigation", { name: "Price" }).getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "page");
  // The save and More buttons on a card sit side by side with a gap, not on top of each other.
  const card = visitor.locator("[data-discover-desktop] [data-slot=listing-card]").first();
  const save = await card.locator("xpath=..").getByRole("link", { name: /Sign in to save/ }).boundingBox(), more = await card.getByRole("button", { name: /More options/ }).boundingBox();
  expect(save && more && save.x + save.width <= more.x).toBe(true);
  await visitor.getByRole("button", { name: "List view" }).click();
  await expect(visitor.locator("[data-discover-desktop] [data-discover-row]")).toHaveCount(2);
  await visitor.getByRole("button", { name: "Grid view" }).click();
  await visitor.locator("[data-catalog-sort]").click();
  await visitor.getByRole("option", { name: "Newest" }).click();
  await expect(visitor).toHaveURL(/sort=newest/);
  await visitor.getByRole("navigation", { name: "Price" }).getByRole("link", { name: "Paid" }).click();
  await expect(visitor.getByText("No results")).toBeVisible();
  await visitor.goto("/courses");
  await hydrated(visitor);
  await audit(visitor, "courses");

  // /products: only downloads.
  await visitor.goto("/products");
  await hydrated(visitor);
  await expect(visitor.getByRole("heading", { name: "Products", level: 1 })).toBeVisible();
  await expect(visitor.getByRole("heading", { name: "Welcome guide", level: 3 })).toBeVisible();
  await expect(visitor.getByRole("heading", { name: "Foundations of Prayer" })).toHaveCount(0);
  await audit(visitor, "products");

  // Phone: the h1 is for screen readers, the search row, the pills, then the count and the rows.
  await visitor.setViewportSize({ width: 390, height: 844 });
  await visitor.goto("/courses");
  await hydrated(visitor);
  const h1 = await visitor.getByRole("heading", { name: "Courses", level: 1 }).boundingBox();
  expect(h1 === null || (h1.width <= 1 && h1.height <= 1)).toBe(true);
  await expect(visitor.getByRole("search")).toBeVisible();
  await expect(visitor.getByRole("navigation", { name: "Price" })).toBeHidden();
  const count = await visitor.locator("[data-catalog-count]").boundingBox(), firstRow = await visitor.locator("[data-discover-phone] [data-discover-row]").first().boundingBox();
  expect(count && firstRow && firstRow.y - (count.y + count.height) >= 8).toBe(true);
  await expect(visitor.locator("[data-catalog-count]")).toHaveText("2 results");
  // Price lives in the filter sheet; the button shows a dot while a filter is on.
  await visitor.getByRole("button", { name: "Filter discoveries" }).click();
  await visitor.getByRole("dialog").getByLabel("Price").selectOption("0");
  await visitor.getByRole("button", { name: /Show results/ }).click();
  await expect(visitor).toHaveURL(/free=0/);
  await expect(visitor.locator("[data-discover-filters][data-active]")).toBeVisible();
  await visitor.goto("/courses");
  await hydrated(visitor);
  await expect(visitor.locator("[data-discover-phone] [data-discover-row]")).toHaveCount(2);
  await expect(visitor.locator("[data-discover-phone] [data-discover-row] img")).toHaveCount(1);
  await visitor.setViewportSize({ width: 1280, height: 900 });

  // The creator page: counts, tabs, About, share, listings; an unknown address is 404.
  await visitor.goto(`/creators/${tenant}`);
  await hydrated(visitor);
  await expect(visitor.getByRole("heading", { name: "Grace Community Church", level: 1 })).toHaveCount(1);
  await expect(visitor.getByRole("navigation", { name: "Type" }).getByRole("link", { name: "Courses 2" })).toBeVisible();
  await expect(visitor.getByRole("navigation", { name: "Harvest" })).toHaveCount(0);
  await expect(visitor.getByText("English", { exact: true })).toHaveCount(0);
  await expect(visitor.getByRole("navigation", { name: "Type" }).getByRole("link", { name: /Courses/ })).toBeVisible();
  await visitor.getByRole("button", { name: "About" }).click();
  await expect(visitor.locator("[data-creator-about]")).toContainText("A church that studies, prays and serves together.");
  await expect(visitor.locator("[data-creator-about]").getByRole("link", { name: /Open in maps/ })).toHaveAttribute("href", /maps/);
  await visitor.keyboard.press("Escape");
  await expect(visitor.locator("[data-creator-grid] [data-slot=listing-card]")).toHaveCount(4);
  await visitor.getByRole("navigation", { name: "Type" }).getByRole("link", { name: /Courses/ }).click();
  await expect(visitor).toHaveURL(/type=course/);
  await expect(visitor.locator("[data-creator-grid] [data-slot=listing-card]")).toHaveCount(2);
  await expect(visitor.locator("[data-creator-grid] img[data-listing-cover]")).toHaveCount(1);
  await visitor.getByRole("button", { name: "Share" }).click();
  await expect(visitor.getByRole("dialog", { name: "Share this page" }).getByRole("textbox", { name: "Link" })).toHaveValue(new RegExp(`/creators/${tenant}$`));
  await visitor.keyboard.press("Escape");
  expect((await visitor.goto(`/creators/${crypto.randomUUID()}`))?.status()).toBe(404);
  await visitor.goto(`/creators/${tenant}`);
  await hydrated(visitor);
  await audit(visitor, "creator");
  // Phone: the detail bar, the compact header, the pills and rows; More holds Share.
  await visitor.setViewportSize({ width: 390, height: 844 });
  await visitor.goto(`/creators/${tenant}`);
  await hydrated(visitor);
  await expect(visitor.getByTestId("phone-detail-header")).toBeVisible();
  await expect(visitor.locator("[data-creator-header]").getByRole("heading", { name: "Grace Community Church", level: 1 })).toBeVisible();
  await expect(visitor.getByRole("navigation", { name: "Type" }).getByRole("link", { name: /Courses 2/ })).toBeVisible();
  await visitor.getByRole("button", { name: "About" }).click();
  await expect(visitor.locator("[data-creator-about]")).toContainText("Springfield");
  await visitor.keyboard.press("Escape");
  await visitor.locator("[data-creator-more]").click();
  await visitor.getByRole("menuitem", { name: "Share" }).click();
  await expect(visitor.getByRole("dialog", { name: "Share this page" })).toBeVisible();
  await visitor.keyboard.press("Escape");
  await visitor.setViewportSize({ width: 1280, height: 900 });

  // The author page: the creator page's screen for the owner's public courses and products; each card opens its landing page; anything else is 404.
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Pastor Ruth Example", locale: null, cityRegion: null } })).ok()).toBe(true);
  const authorId = (await (await page.request.get("/api/auth/get-session")).json()).user.id as string, authorPage = `/creators/${tenant}/authors/${authorId}`;
  // A name is shown only by the person's own yes: without one the address answers like an unknown author.
  expect((await visitor.goto(authorPage))?.status()).toBe(404);
  await send("put", `${api}/catalog/${withCover.id}/author`, { own: { shown: true, line: "" } });
  for (const item of [withCover, plain, download]) await send("put", `${api}/catalog/${item.id}/author`, { authorUserId: authorId });
  expect((await visitor.goto(authorPage))?.status()).toBe(200);
  await hydrated(visitor);
  await expect(visitor.getByRole("heading", { name: "Pastor Ruth Example", level: 1 })).toBeVisible();
  const authorCards = visitor.locator("[data-creator-grid] [data-slot=listing-card]");
  await expect(authorCards).toHaveCount(3);
  await expect(visitor.locator("[data-creator-grid]").getByRole("heading", { name: "Grace Bible Study" })).toHaveCount(0);
  await expect(visitor.locator("[data-creator-grid]").getByRole("link", { name: /Foundations of Prayer/ }).first()).toHaveAttribute("href", `/courses/prayer-${suffix}`);
  await expect(visitor.locator("[data-creator-grid]").getByRole("link", { name: /Welcome guide/ }).first()).toHaveAttribute("href", `/products/welcome-guide-${suffix}`);
  await expect(visitor.getByRole("navigation", { name: "Type" })).toHaveCount(0);
  await visitor.getByRole("button", { name: "Share" }).click();
  await expect(visitor.getByRole("dialog", { name: "Share this page" }).getByRole("textbox", { name: "Link" })).toHaveValue(new RegExp(`/creators/${tenant}/authors/${authorId}$`));
  await visitor.keyboard.press("Escape");
  await visitor.locator("[data-creator-grid]").getByRole("link", { name: /Foundations of Prayer/ }).first().click();
  await expect(visitor).toHaveURL(new RegExp(`/courses/prayer-${suffix}$`));
  await expect(visitor.getByRole("heading", { name: "Foundations of Prayer", level: 1 })).toBeVisible();
  // Unknown author, a signed-in person with nothing public in this ministry, an unknown ministry and a malformed address all answer 404.
  const nobody = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" })).newPage();
  await signIn(nobody);
  expect((await nobody.request.put("/api/account/profile", { headers: { origin }, data: { name: "Mark Example", locale: null, cityRegion: null } })).ok()).toBe(true);
  const nobodyId = (await (await nobody.request.get("/api/auth/get-session")).json()).user.id as string;
  for (const path of [`/creators/${tenant}/authors/${crypto.randomUUID()}`, `/creators/${tenant}/authors/${nobodyId}`, `/creators/${crypto.randomUUID()}/authors/${authorId}`, `/creators/not-a-ministry/authors/${authorId}`]) {
    expect((await visitor.goto(path))?.status(), path).toBe(404);
  }
  await nobody.context().close();
  await visitor.goto(authorPage);
  await hydrated(visitor);
  await audit(visitor, "author");
  // Phone: the detail bar over the cover and the rows; More holds Share.
  await visitor.setViewportSize({ width: 390, height: 844 });
  await visitor.goto(authorPage);
  await hydrated(visitor);
  await expect(visitor.getByTestId("phone-detail-header")).toBeVisible();
  await expect(visitor.locator("[data-creator-phone] [data-discover-row]")).toHaveCount(3);
  await visitor.setViewportSize({ width: 1280, height: 900 });

  // Signed in on desktop the pages sit in the member shell (the icon rail with the free app's tabs); signed out they do not.
  for (const path of ["/discover", "/courses", "/products", `/creators/${tenant}`]) {
    await page.goto(path);
    await hydrated(page);
    const rail = page.getByRole("navigation", { name: "Harvest" });
    await expect(rail.getByRole("link", { name: "Discover" })).toHaveAttribute("aria-current", "page");
    await expect(rail.getByRole("link", { name: "Home" })).toBeVisible();
    await expect(rail.getByRole("link", { name: "Library" })).toHaveAttribute("href", "/account/library");
    await expect(rail.getByRole("link", { name: "Learning" })).toHaveCount(0);
    // Communities is Connect's second view, not a rail entry of its own.
    await expect(rail.getByRole("link", { name: "Connect" })).toHaveAttribute("href", "/account/connect");
    await expect(rail.getByRole("link", { name: "Communities" })).toHaveCount(0);
    // Bible is a live page since the Bible reader screens (12 Dec 2026) and Events since the free app layout (18 Dec 2026): no rail item is disabled any more.
    await expect(rail.getByRole("link", { name: "Bible" })).toHaveAttribute("href", "/bible");
    await expect(rail.getByRole("link", { name: "Calendar" })).toHaveAttribute("href", "/account/calendar");
    await expect(rail.locator("[aria-disabled=true]")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Account" }).getByRole("link", { name: "Profile" })).toHaveAttribute("href", "/account/profile");
    await expect(page.getByText("English", { exact: true })).toHaveCount(0);
    await visitor.goto(path);
    await hydrated(visitor);
    await expect(visitor.getByRole("navigation", { name: "Harvest" })).toHaveCount(0);
  }
  await page.goto("/discover");
  await hydrated(page);
  await audit(page, "discover-member");
  await page.goto("/courses");
  await hydrated(page);
  await audit(page, "courses-member");
  await page.goto(`/creators/${tenant}`);
  await hydrated(page);
  await audit(page, "creator-member");

  // The owner's access screen: stats, then the dialog with the select, the community picker and Copy link.
  const openAccess = async () => {
    await page.goto(`/workspaces/${tenant}/products/${withCover.id}`);
    await hydrated(page);
    const width = page.viewportSize()!.width;
    // Phones: a saved course is the one-screen builder; access is one of its drawers.
    if (width < 1024) { await page.locator('[data-builder-section="access"]').click(); }
    else await page.getByRole("button", { name: /^(Step \d+ )?Access/ }).first().click();
  };
  await openAccess();
  // No community is chosen yet, so there are no figures to show.
  await expect(page.locator("[data-access-summary]")).toBeVisible();
  await expect(page.locator("[data-access-stats]")).toHaveCount(0);
  await page.getByRole("button", { name: "Change" }).click();
  const dialog = page.getByRole("dialog", { name: "Who can open this" });
  await dialog.getByRole("combobox", { name: "Who can open it" }).click();
  await page.getByRole("option", { name: /Community members/ }).click();
  await expect(dialog.getByText("Members of the chosen communities can open it. Everyone else cannot.")).toBeVisible();
  await dialog.getByRole("option", { name: /Grace Bible Study/ }).click();
  await expect.poll(async () => ((await (await page.request.get(`${api}/catalog/${withCover.id}`)).json()).communityIds as string[])).toEqual([community.id]);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.locator("[data-access-summary]")).toContainText("Community members");
  await expect(page.locator("[data-access-stats]")).toContainText("Communities chosen");
  await expect(page.locator("[data-access-stats]")).toContainText("Memberships with access");
  await expect.poll(async () => (await (await page.request.get(`${api}/catalog/${withCover.id}`)).json()).publicationVisibility).toBe("community");
  // Another admin changes access while this editor is open: this editor's own change must conflict, never overwrite theirs.
  await page.getByRole("button", { name: "Change" }).click();
  const reopened = page.getByRole("dialog", { name: "Who can open this" });
  const live = await (await page.request.get(`${api}/catalog/${withCover.id}`)).json();
  await send("put", `${api}/catalog/${withCover.id}/publication`, { version: live.version, visibility: "community" });
  await reopened.getByRole("combobox", { name: "Who can open it" }).click();
  await page.getByRole("option", { name: /Link only/ }).click();
  await reopened.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "changed since you opened it" })).toBeVisible();
  expect((await (await page.request.get(`${api}/catalog/${withCover.id}`)).json()).publicationVisibility).toBe("community");
  // A signed-out visitor cannot open members-only content; an unknown signed-in person cannot enrol.
  expect((await visitor.request.get(`/api/catalog/prayer-${suffix}/content`)).status()).toBe(401);
  const outsider = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" })).newPage();
  await signIn(outsider);
  expect((await outsider.request.post(`/api/catalog/prayer-${suffix}/enrolment`, { headers: { origin } })).status()).toBeGreaterThanOrEqual(400);
  // The members-only item leaves the public listings.
  await visitor.goto("/courses");
  await expect(visitor.getByRole("heading", { name: "Foundations of Prayer" })).toHaveCount(0);

  await page.getByRole("button", { name: "Change" }).click().catch(() => undefined);
  await page.keyboard.press("Escape");
  await audit(page, "access", { phoneTargets: "[data-access-dialog]", after: async () => {
    await openAccess();
    await page.getByRole("button", { name: "Change" }).click();
    await expect(page.getByRole("dialog", { name: "Who can open this" })).toBeVisible();
  } });
  expect(errors).toEqual([]);
  await admin.end();
});
