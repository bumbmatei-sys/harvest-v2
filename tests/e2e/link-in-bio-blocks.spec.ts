import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

const expect = baseExpect.configure({ timeout: 20000 });
// Link in bio rework PR 2: the owner adds the new block types (video, contact, location, Live now, testimonials), publishes and a visitor sees them; axe at
// 360 and 1280 in light and dark, and 44px targets on a phone. Products, courses, PDFs and forms need seeded records and are covered by the integration test.
// Transfers to the file store are held or refused with page.route, which does not see a request that passes the offline service worker.
test.use({ actionTimeout: 60000, reducedMotion: "reduce", serviceWorkers: "block" });
const evidence = process.env.FOUNDER_SHOTS ?? "test-results/link-in-bio-blocks";
const post = (page: Page, url: string, data: unknown = {}) => page.request.post(url, { headers: { origin }, data });
const smallTargets = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-bio-block] a, [data-bio-block] button, li[data-bio-block] a")]
  .filter((el) => !el.closest("[inert]") && el.getClientRects().length > 0).filter((el) => { const r = el.getBoundingClientRect(); return r.height < 44 || r.width < 44; })
  .map((el) => `${el.tagName} ${el.textContent?.trim().slice(0, 30)} ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`));

const step = (page: Page, name: string) => { const label = new RegExp(`^${name}\\s+(Done|Current step|Needs attention|Not started|Completed|Upcoming)`);
  return page.getByRole("button", { name: label }).or(page.getByRole("link", { name: label })).or(page.getByRole("tab", { name: label })).first(); };
/** axe, retried when the dev server reloads the page mid-run (a late compile or a restart); a real violation is returned, never retried away. */
async function axe(page: Page) {
  for (let attempt = 0; ; attempt++) {
    try { await settleForAxe(page); return (await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations; }
    catch (error) { if (attempt >= 6 || !/Execution context was destroyed|navigat|appendChild/i.test(String(error))) throw error; await page.waitForTimeout(2000); await page.waitForLoadState("load"); }
  }
}
async function audit(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await expect(async () => { await page.reload(); }).toPass({ timeout: 90_000 });
    await expect(page.locator("[data-bio-page]").first()).toBeVisible();
    for (const [label, width, height] of [["phone", 360, 800], ["desktop", 1280, 900]] as const) {
      await page.setViewportSize({ width, height });
      const found = await axe(page);
      expect(found.map((v) => `${label}/${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      // Polled, so a dev-server reload mid-check is retried rather than failing the scene.
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), { timeout: 30_000 }).toBe(true);
      if (width === 360) await expect.poll(() => smallTargets(page), { timeout: 30_000, message: `${name} ${scheme}` }).toEqual([]);
      await page.screenshot({ path: `${evidence}/${name}-${label}-${scheme}.png`, fullPage: true });
    }
  }
}

test("owner adds the new blocks and a visitor sees them", async ({ page, browser }) => {
  test.setTimeout(420000);
  const handle = `blocks-${Date.now().toString(36)}`;
  await mkdir(evidence, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Hope Chapel", audience: "church" })).json()).tenantId as string;
  await page.context().setExtraHTTPHeaders({});
  const profile = `/api/workspaces/${tenant}/profile`, current = await (await page.request.get(profile)).json();
  expect((await page.request.put(profile, { headers: { origin }, data: { version: current.version, fields: { name: { value: "Hope Chapel", visibility: "public" },
    email: { value: "hello@example.invalid", visibility: "public" }, phone: { value: "+351 912 345 678", visibility: "public" } },
    locations: [{ name: "Main hall", address1: "Rua Augusta 1", city: "Lisboa", country: "PT", serviceTimes: ["Sunday 10:00"], primary: true, visibility: "public" }] } })).status()).toBe(200);
  // A hand-typed Live block already on a page stays and works; new pages are offered the ministry's own livestream instead (checked below).
  const bio = `/api/workspaces/${tenant}/link-in-bio`, typed = await (await page.request.get(bio)).json();
  expect((await page.request.put(bio, { headers: { origin }, data: { version: typed.version, definition: { ...typed.draft, name: "Hope Chapel",
    blocks: [{ type: "live", id: "live0001", hidden: false, tab: "home", title: "Live now", url: "https://example.org/old", on: false }] } } })).status()).toBe(200);
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.locator('[data-testid="cover-input"]').nth(1).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("Photo updated.").first()).toBeVisible({ timeout: 90_000 });

  await step(page, "Links and blocks").click();
  await page.getByRole("radio", { name: "Single page" }).click();
  const add = async (name: string) => { await page.getByRole("button", { name: "Add block" }).click(); await page.getByRole("menuitem", { name }).click(); };
  // Video: only a YouTube or VK link is accepted.
  await add("Video");
  await page.getByLabel("Video link (YouTube or VK)").fill("https://example.org/not-a-video");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Paste a YouTube or VK video link.")).toBeVisible();
  await page.getByLabel("Video link (YouTube or VK)").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await page.getByLabel("Title (optional)").fill("Welcome to Hope Chapel");
  // Contact and Locations are filled from Settings (the facts set above), not typed on the page.
  await add("Contact");
  await add("Locations");
  await page.getByRole("button", { name: "Add block" }).click();
  await expect(page.getByRole("menuitem", { name: "Livestream" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Live now" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByLabel("Live stream link", { exact: true }).fill("https://example.org/live");
  await page.getByRole("switch", { name: /Live now/ }).click();
  await add("Testimonials");
  await page.getByLabel("Quote").fill("This church welcomed our family.");
  await page.getByLabel("Name", { exact: true }).last().fill("Maria");
  await expect(page.locator("[data-bio-preview] [data-bio-live-badge]")).toBeVisible();
  await expect(page.locator("[data-bio-preview] [data-bio-reach]")).toBeVisible();
  await expect(page.locator("[data-bio-preview] [data-bio-places]")).toContainText("Rua Augusta 1");

  await step(page, "Publish").click();
  await page.getByLabel("Address name").fill(handle);
  await expect(page.getByText("Available.")).toBeVisible();
  await page.getByRole("button", { name: "Publish", exact: true }).first().click();
  await expect(page.getByText("Published.", { exact: true }).first()).toBeVisible({ timeout: 90_000 });

  // The editor stays closed while the visitor page is audited: two open dev pages made the dev server's hot reload restart the visitor page every few seconds.
  await page.goto("about:blank");
  const visitor = await browser.newContext({ baseURL: origin, reducedMotion: "reduce" });
  const pub = await visitor.newPage();
  await expect(async () => { expect((await pub.goto(`/l/${handle}`))?.status()).toBe(200); }).toPass({ timeout: 90_000 });
  expect(new URL(pub.url()).pathname).toBe(`/@${handle}`);
  await expect(pub.locator("[data-lesson-video-facade]")).toBeVisible();
  await expect(pub.locator("iframe")).toHaveCount(0);
  await expect(pub.locator('[data-bio-contact-channel="email"]')).toHaveAttribute("href", "mailto:hello@example.invalid");
  await expect(pub.locator('[data-bio-contact-channel="phone"]')).toHaveAttribute("href", "tel:+351912345678");
  await expect(pub.getByRole("link", { name: /Get directions/ })).toHaveAttribute("href", "https://www.google.com/maps/dir/?api=1&destination=Main+hall%2C+Rua+Augusta+1%2C+Lisboa%2C+PT");
  await expect(pub.locator("[data-bio-live]")).toHaveAttribute("href", "https://example.org/live");
  await expect(pub.locator("[data-bio-live-badge]")).toHaveText("Live");
  await expect(pub.locator("[data-bio-testimonials]")).toContainText("This church welcomed our family.");
  await audit(pub, "blocks-public");

  // Live now switched off: the block leaves the public page.
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await step(page, "Links and blocks").click();
  await page.getByRole("switch", { name: /Live now/ }).click();
  await page.getByRole("button", { name: "Publish changes", exact: true }).first().click();
  await expect(page.getByText("Published.", { exact: true }).first()).toBeVisible({ timeout: 90_000 });
  await pub.reload();
  await expect(pub.locator("[data-bio-live]")).toHaveCount(0);
  await visitor.close();
});

test("gallery with a full-screen viewer, share with QR code, and a countdown", async ({ page, browser }) => {
  test.setTimeout(600000);
  const handle = `extras-${Date.now().toString(36)}`;
  await mkdir(evidence, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Light Chapel", audience: "church" })).json()).tenantId as string;
  await page.context().setExtraHTTPHeaders({});
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.locator('[data-testid="cover-input"]').nth(1).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("Photo updated.").first()).toBeVisible({ timeout: 90_000 });
  await step(page, "Links and blocks").click();
  await page.getByRole("radio", { name: "Single page" }).click();
  const add = async (name: string) => { await page.getByRole("button", { name: "Add block" }).click(); await page.getByRole("menuitem", { name }).click(); };
  await add("Photo gallery");
  // An empty gallery cannot be saved.
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Fix highlighted fields").first()).toBeVisible();
  // Several pictures at once: the ones that work are added, the one that does not is named with its reason.
  await page.locator('[data-testid="gallery-input"]').setInputFiles([{ name: "one.png", mimeType: "image/png", buffer: png }, { name: "broken.png", mimeType: "image/png", buffer: Buffer.from("GIF89a") }, { name: "two.png", mimeType: "image/png", buffer: png }]);
  await expect(page.locator("[data-bio-gallery-editor] li")).toHaveCount(2, { timeout: 90_000 });
  await expect(page.locator('[data-bio-gallery-editor] [role="status"]')).toContainText("broken.png could not be added. Use a JPG, PNG or WebP image.");
  await expect(page.locator("[data-bio-preview] [data-bio-gallery-thumb] img")).toHaveCount(2, { timeout: 30_000 });
  await add("Share and QR code");
  await add("Countdown");
  await page.getByLabel("Label").last().fill("Easter Sunday");
  await expect(page.locator("[data-bio-preview] [data-bio-countdown-bar]")).toBeVisible();

  await step(page, "Publish").click();
  await page.getByLabel("Address name").fill(handle);
  await expect(page.getByText("Available.")).toBeVisible();
  await page.getByRole("button", { name: "Publish", exact: true }).first().click();
  await expect(page.getByText("Published.", { exact: true }).first()).toBeVisible({ timeout: 90_000 });

  const visitor = await browser.newContext({ baseURL: origin, reducedMotion: "reduce" });
  const pub = await visitor.newPage();
  await expect(async () => { expect((await pub.goto(`/l/${handle}`))?.status()).toBe(200); }).toPass({ timeout: 90_000 });
  expect(new URL(pub.url()).pathname).toBe(`/@${handle}`);
  // Gallery: two thumbnails from the public redirect; the viewer moves with the buttons and the arrow keys.
  await expect(pub.locator("[data-bio-gallery-thumb]")).toHaveCount(2);
  const first = await pub.locator("[data-bio-gallery-thumb] img").first().getAttribute("src");
  expect(first).toMatch(new RegExp(`^/@${handle}/gallery/[0-9a-f-]{36}$`));
  expect((await pub.request.get(first!, { maxRedirects: 0 })).status()).toBe(302);
  await pub.locator("[data-bio-gallery-thumb]").first().click();
  await expect(pub.locator("[data-photo-counter]")).toHaveText("1 of 2");
  await pub.getByRole("button", { name: "Next photo" }).click();
  await expect(pub.locator("[data-photo-counter]")).toHaveText("2 of 2");
  await pub.keyboard.press("ArrowLeft");
  await expect(pub.locator("[data-photo-counter]")).toHaveText("1 of 2");
  const found = (await new AxeBuilder({ page: pub }).include("[data-photo-viewer]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
  expect(found.map((v) => v.id)).toEqual([]);
  await pub.screenshot({ path: `${evidence}/gallery-viewer-desktop-light.png` });
  await pub.keyboard.press("Escape");
  // Share: the page address, a QR code from the server and a PNG download.
  await pub.locator("[data-bio-share]").click();
  await expect(pub.getByLabel("Page link")).toHaveValue(`${origin}/@${handle}`);
  await expect(pub.locator("[data-bio-share-qr]")).toHaveAttribute("src", `/@${handle}/qr`);
  const qr = await pub.request.get(`/l/${handle}/qr`);
  expect(qr.status()).toBe(200); expect(qr.headers()["content-type"]).toContain("image/svg+xml");
  const download = await pub.request.get(`/l/${handle}/qr?format=png&download=1`);
  expect(download.headers()["content-type"]).toBe("image/png"); expect(download.headers()["content-disposition"]).toContain(`${handle}-qr.png`);
  expect((await pub.request.get("/l/no-such-page/qr")).status()).toBe(404);
  await pub.screenshot({ path: `${evidence}/share-dialog-desktop-light.png` });
  await pub.keyboard.press("Escape");
  // Countdown bar with the date written out.
  await expect(pub.locator("[data-bio-countdown] time")).not.toHaveText("");
  await expect(pub.locator("[data-bio-countdown-bar]")).toBeVisible();
  await audit(pub, "extras-public");
  await visitor.close();
});

test("pictures that arrive late keep what was typed meanwhile, too many are named, and a closed block still says why one failed", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, `gallery-late-${Date.now()}@example.invalid`);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Light Chapel", audience: "church" })).json()).tenantId as string;
  await page.context().setExtraHTTPHeaders({});
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await step(page, "Links and blocks").click();
  await page.getByRole("radio", { name: "Single page" }).click();
  const add = async (name: string) => { await page.getByRole("button", { name: "Add block" }).click(); await page.getByRole("menuitem", { name }).click(); };
  await add("Photo gallery");
  await add("Share and QR code");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const picture = (name: string) => ({ name, mimeType: "image/png", buffer: png });
  const gallery = page.locator("[data-bio-gallery-editor]"), photos = gallery.locator("li"), input = page.locator('[data-testid="gallery-input"]');

  let release: () => void = () => {}, held = false;
  const gate = new Promise<void>((done) => { release = done; });
  const storage = (url: URL) => url.pathname.startsWith("/harvest-files-test/");
  await page.route(storage, async (route) => { if (route.request().method() === "PUT" && !held) { held = true; await gate; } await route.fallback(); });
  await input.setInputFiles(picture("first.png"));
  await expect.poll(() => held, { timeout: 90_000 }).toBe(true);
  await gallery.locator('[id^="gt-"]').fill("Our summer");
  await page.getByRole("button", { name: /^Remove .*Share/ }).click();
  release();
  await expect(photos).toHaveCount(1, { timeout: 90_000 });
  await expect(gallery.locator('[id^="gt-"]')).toHaveValue("Our summer");
  await expect(page.getByRole("button", { name: /^Remove .*Share/ })).toHaveCount(0);

  // Eleven places are left: the broken file takes none of them, and the one picture too many is named.
  await input.setInputFiles([{ name: "broken.png", mimeType: "image/png", buffer: Buffer.from("GIF89a") }, ...Array.from({ length: 12 }, (_, index) => picture(`p${index + 1}.png`))]);
  await expect(photos).toHaveCount(12, { timeout: 180_000 });
  await expect(gallery.getByRole("status")).toContainText("broken.png could not be added.");
  await expect(gallery.getByRole("status")).toContainText("1 picture was not added: up to 12. p12.png");

  // The block is removed while a picture is still on its way and fails: the reason is said all the same.
  await gallery.getByRole("button", { name: "Remove photo 1", exact: true }).click();
  let fail: () => void = () => {}, asked = false;
  const failing = new Promise<void>((done) => { fail = done; });
  await page.route("**/link-in-bio/gallery/cover/uploads", async (route) => { asked = true; await failing; await route.fulfill({ status: 500, contentType: "application/json", body: "{}" }); });
  await input.setInputFiles(picture("late.png"));
  await expect.poll(() => asked).toBe(true);
  await page.getByRole("button", { name: /^Remove .*[Gg]allery/ }).click();
  fail();
  await expect(page.getByText("The image could not be uploaded. Try again.")).toBeVisible();
});
