import { spawn, type ChildProcess } from "node:child_process";
import { readFile } from "node:fs/promises";
import { expect as base, test, type BrowserContext, type Page } from "./helpers/test";
import { publicEvent } from "./helpers/public-events";
import { origin, signIn } from "./helpers/session";

// Public pages on a separate website address (docs/plans/new-domain.md section 4). A second server of the same build answers two host names:
// 127.0.0.1 is the app and localhost is the website. Synthetic data only; nothing is sent.
const expect = base.configure({ timeout: 30_000 });
const port = Number(process.env.E2E_PORT ?? "3100") + 7;
const app = `http://127.0.0.1:${port}`, website = `http://localhost:${port}`;
let server: ChildProcess | undefined;

test.use({ actionTimeout: 30_000, viewport: { width: 390, height: 844 } });
test.skip(process.env.E2E_SERVER !== "production", "a second development server cannot share the source tree");
test.beforeAll(async () => {
  test.setTimeout(180_000);
  const set = JSON.parse(await readFile(`${process.env.HARVEST_E2E_MAILBOX}.server-env`, "utf8")) as Record<string, string>;
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)],
    { stdio: "ignore", env: { ...process.env, ...set, BETTER_AUTH_URL: app, MARKETING_ORIGIN: website } });
  await expect.poll(() => fetch(`${app}/sign-in`).then((response) => response.status, () => 0), { timeout: 150_000 }).toBe(200);
});
test.afterAll(() => { server?.kill("SIGTERM"); });

/** Every answer of the website address while a page is used: none may set a cookie, and none may be a refusal. */
function watch(context: BrowserContext) {
  const refused: string[] = [], cookies: string[] = [];
  context.on("response", (response) => {
    const url = new URL(response.url());
    if (url.origin !== website) return;
    if (response.status() >= 400) refused.push(`${response.status()} ${url.pathname}`);
    void response.headerValue("set-cookie").then((value) => { if (value) cookies.push(url.pathname); });
  });
  return { refused, cookies };
}
/** Links that stay on the website must be public pages; everything of the app's must name the app. */
const strayLinks = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].map((link) => link.getAttribute("href")!)
  .filter((href) => href.startsWith("/") && !href.startsWith("/@")));

test("a public page answers on the website address, signed out, and nothing else does", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const headers = { origin };
  const created = await page.request.post("/api/workspaces", { headers, data: { name: "Two Doors Church", audience: "church" }, timeout: 120_000 });
  expect(created.ok(), await created.text()).toBe(true);
  const tenant = (await created.json() as { tenantId: string }).tenantId, api = `/api/workspaces/${tenant}`, handle = `doors-${Date.now().toString(36)}`;
  const event = await publicEvent(page, tenant, "Harvest supper", new Date(Date.now() + 6 * 86_400_000), { location: "12 Garden Street" });
  const owned = await (await page.request.get(`${api}/link-in-bio`)).json();
  const saved = await page.request.put(`${api}/link-in-bio`, { headers, data: { version: owned.version, handle, definition: { ...owned.draft, name: "Two Doors Church", cover: false, blocks: [
    { type: "events", id: "block001", hidden: false, tab: "home", title: "Events", mode: "latest", slugs: [], seeAll: true }] } } });
  expect(saved.ok(), await saved.text()).toBe(true);
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.locator('[data-image-slot="circle"] input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect(page.locator('[data-image-slot="circle"]')).toHaveAttribute("data-filled", "true", { timeout: 90_000 });
  const now = await (await page.request.get(`${api}/link-in-bio`)).json();
  const published = await page.request.post(`${api}/link-in-bio/publication`, { headers, data: { action: "publish", version: now.version }, timeout: 120_000 });
  expect(published.ok(), await published.text()).toBe(true);

  // A visitor who is signed in to the app and also carries that session's cookie to the website address (a forged or domain-wide cookie).
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", serviceWorkers: "allow",
    extraHTTPHeaders: { "x-forwarded-for": `10.${Math.floor(Math.random() * 254) + 1}.7.9` } });
  const session = await page.context().cookies(origin);
  await context.addCookies([...session, ...session.map((cookie) => ({ ...cookie, domain: "localhost" }))]);
  const seen = watch(context), visitor = await context.newPage();
  const errors: string[] = [];
  visitor.on("pageerror", (error) => errors.push(error.message));

  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    await visitor.setViewportSize({ width, height });
    await visitor.goto(`${website}/@${handle}`, { waitUntil: "networkidle" });
    await expect(visitor.getByRole("heading", { name: "Two Doors Church", level: 1 })).toBeVisible();
    await expect(visitor.locator('link[rel="canonical"]')).toHaveAttribute("href", `${website}/@${handle}`);
    expect(await strayLinks(visitor)).toEqual([]);
  }
  await expect.poll(() => visitor.evaluate(() => navigator.serviceWorker.getRegistrations().then((all) => all.length))).toBe(0);
  for (const path of ["/ministry", "/events", "/courses", "/give", `/events/${event.slug}`]) {
    await visitor.goto(`${website}/@${handle}${path}`, { waitUntil: "networkidle" });
    expect(await strayLinks(visitor), path).toEqual([]);
  }
  // Signed out there, cookie or not: answering asks to sign in, on the app, and comes back to this page.
  await expect(visitor.getByRole("link", { name: "Sign in to RSVP" })).toHaveAttribute("href", `${app}/sign-in?next=${encodeURIComponent(`/@${handle}/events/${event.slug}`)}`);

  // A visitor's action works from the website itself.
  await visitor.goto(`${website}/@${handle}`, { waitUntil: "networkidle" });
  // One wide block alone on a computer screen holds its height (it used to stretch without end).
  const height = () => visitor.evaluate(() => document.documentElement.scrollHeight), before = await height();
  await visitor.waitForTimeout(1_000);
  expect(await height()).toBe(before);
  await visitor.locator("[data-giving-report]").click();
  await visitor.getByRole("dialog").getByRole("radio").first().click();
  const reported = visitor.waitForResponse((response) => response.url() === `${website}/@${handle}/report`);
  await visitor.getByRole("dialog").getByRole("button", { name: /send/i }).click();
  expect((await reported).status()).toBe(200);
  expect(seen.refused).toEqual([]);
  expect(seen.cookies).toEqual([]);
  expect(errors).toEqual([]);

  // Cross-site writes, both ways, are answered like a missing page.
  const report = (target: string, from: string) => context.request.post(`${target}/@${handle}/report`, { headers: { origin: from }, data: { reason: "other" } });
  expect((await report(website, app)).status()).toBe(404);
  expect((await report(app, website)).status()).toBe(404);
  expect((await report(website, "https://elsewhere.example.test")).status()).toBe(404);
  // Nothing else of the app is reachable on the website address, and nothing redirects away.
  for (const path of ["/", "/sign-in", "/api/auth/get-session", "/api/workspaces", `/workspaces/${tenant}`, "/account", "/sw.js", "/manifest.webmanifest", `/l/${handle}`]) {
    const answer = await context.request.get(`${website}${path}`, { maxRedirects: 0 });
    expect([path, answer.status(), answer.headers()["location"]]).toEqual([path, 404, undefined]);
  }
  // A doubled slash is tidied by the framework before anything else: it stays on this address, never another site.
  const doubled = await context.request.get(`${website}//elsewhere.example.test`, { maxRedirects: 0 });
  expect(new URL(doubled.headers()["location"] ?? "/", website).origin).toBe(website);
  expect((await context.request.get(`${website}//elsewhere.example.test`)).status()).toBe(404);
  expect((await context.request.post(`${website}/api/workspaces`, { headers: { origin: app }, data: { name: "No", audience: "church" } })).status()).toBe(404);

  // The app address keeps working for the same page, signed in, with no cached copy shared between the two.
  const signed = await context.newPage();
  await signed.goto(`${app}/@${handle}/events/${event.slug}`, { waitUntil: "networkidle" });
  await expect(signed.locator("[data-public-rsvp] [data-rsvp-buttons]")).toBeVisible();
  const again = await context.request.get(`${website}/@${handle}/events/${event.slug}`);
  expect(again.headers()["cache-control"]).toContain("no-store");
  await context.close();
});
