import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// A whole made-up ministry's page as a visitor sees it, on a phone and a computer, light and dark. Synthetic data only; nothing is paid or sent.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/published-page";

/** No sideways scroll on anything that is photographed. */
const fits = async (page: Page) => expect(await page.evaluate(() => [document.documentElement.scrollWidth - document.documentElement.clientWidth, document.body.scrollWidth - document.body.clientWidth])).toEqual([0, 0]);

/** Initials on a soft ground: the ministry's picture. */
const initials = async (page: Page) => Buffer.from((await page.evaluate(() => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 600, height: 600 }), c = canvas.getContext("2d")!;
  c.fillStyle = "#1d455a"; c.fillRect(0, 0, 600, 600); c.fillStyle = "#ffffff"; c.font = "600 240px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("HL", 300, 316);
  return canvas.toDataURL("image/png");
})).split(",")[1], "base64");

test("a full ministry page has every block in one look, with Give beside Follow and its card beside the content on a computer", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const headers = { origin };
  const ok = async <T = { id: string; version: number }>(method: "post" | "put", path: string, data: unknown) => {
    const response = await page.request[method](path, { headers, data });
    expect(response.status(), `${method} ${path}`).toBeLessThan(300);
    return await response.json() as T;
  };
  const tenant = (await ok<{ tenantId: string }>("post", "/api/workspaces", { name: "Harbour Light Church", audience: "church" })).tenantId;
  const api = `/api/workspaces/${tenant}`, stamp = Date.now().toString(36), handle = `harbour-${stamp}`;
  const profile = await (await page.request.get(`${api}/profile`)).json();
  await ok("put", `${api}/profile`, { version: profile.version, published: true,
    fields: { name: { value: "Harbour Light Church", visibility: "public" }, email: { value: "hello@example.invalid", visibility: "public" }, phone: { value: "+351 912 345 678", visibility: "public" }, serviceTimes: { value: ["Sunday 10:00", "Wednesday 19:00"], visibility: "public" } },
    locations: [{ name: "Harbour hall", address1: "12 Garden Street", city: "Valletta", country: "Malta", primary: true, visibility: "public", services: [{ day: 7, time: "10:00", name: "Sunday service" }, { day: 3, time: "19:00", name: "Midweek prayer" }] }] });
  const online = { kind: "paypal", label: "Give online", url: "https://paypal.me/synthetic", enabled: true };
  const way = await ok("post", `${api}/giving/methods`, online);
  const lesson = { title: "Welcome", published: true, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Start here." }] }] } };
  const courses: string[] = [];
  for (const [title, summary] of [["Foundations of faith", "Four lessons"], ["Learning to pray", "Six lessons"]]) {
    const created = await ok("post", `${api}/catalog`, { kind: "course", slug: `${title.toLowerCase().replace(/\W+/g, "-")}-${stamp}`, title, summary, visibility: "listed", lessons: [lesson] });
    await ok("put", `${api}/catalog/${created.id}/state`, { version: created.version, state: "published" });
    courses.push(created.id);
  }

  await page.goto(`${api.replace("/api", "")}/link-in-bio`);
  await page.locator('[data-image-slot="circle"] input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: await initials(page) });
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect(page.locator('[data-image-slot="circle"]')).toHaveAttribute("data-filled", "true", { timeout: 90_000 });

  const owned = await (await page.request.get(`${api}/link-in-bio`)).json();
  const tab = "home", block = (type: string, at: number, more: object) => ({ type, id: `block${String(at).padStart(3, "0")}`, hidden: false, tab, ...more });
  const saved = await ok<{ version: number }>("put", `${api}/link-in-bio`, { version: owned.version, handle, definition: { ...owned.draft, name: "Harbour Light Church", bio: "Sundays at 10:00. Everyone is welcome.",
    socials: [{ network: "instagram", url: "https://instagram.com/synthetic" }, { network: "youtube", url: "https://youtube.com/@synthetic" }],
    blocks: [
      block("link", 1, { label: "Watch our services", url: "https://youtube.com/@synthetic", icon: null }),
      block("link", 2, { label: "New here? Say hello", url: "https://example.org/hello", icon: "mail" }),
      block("link", 3, { label: "Read our story", url: "https://example.org/story", icon: "book" }),
      block("event", 4, { title: "Christmas Eve service", when: "Thursday 18:00", url: "https://example.org/eve" }),
      block("event", 5, { title: "Open kitchen", when: "Every Saturday 12:00", url: "https://example.org/kitchen" }),
      block("catalog", 6, { title: "Free courses", itemIds: courses }),
      block("video", 7, { title: "The light has come", provider: "youtube", videoId: "dQw4w9WgXcQ" }),
      block("testimonials", 8, { items: [{ id: "words001", quote: "I came for the soup and stayed for the people.", name: "Miriam Sample", role: "Neighbor" }] }),
      block("countdown", 9, { title: "Summer camp opens", at: new Date(Date.now() + 40 * 86_400_000).toISOString(), url: "" }),
      block("text", 10, { title: "How we choose who we help", body: "We ask the street first, then we cook." }),
      block("services", 11, { title: "" }),
      block("locations", 12, { title: "" }),
      block("contacts", 13, { title: "" }),
      block("message", 14, { title: "Say hello" }),
      block("giving", 15, { title: "Ways to give" }),
    ] } });
  await ok("post", `${api}/link-in-bio/publication`, { action: "publish", version: saved.version });
  await page.goto("about:blank");

  const guest = await browser.newContext({ baseURL: origin, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, extraHTTPHeaders: { "x-forwarded-for": "198.51.100.71" } });
  const visitor = await guest.newPage();
  await expect(async () => { expect((await visitor.goto(`/@${handle}`))?.status()).toBe(200); }).toPass({ timeout: 90_000 });
  for (const [width, height] of [[390, 844], [768, 1024], [1440, 900]]) for (const scheme of ["light", "dark"] as const) {
    await visitor.setViewportSize({ width, height });
    await visitor.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await visitor.reload();
    const shown = visitor.locator("[data-bio-page]");
    // Every block is on the page once; with a way to give on the page, Give stands beside Follow.
    for (const name of ["video", "testimonials", "countdown", "places", "services", "catalog"]) await expect(shown.locator(`[data-bio-${name}]`)).toHaveCount(1);
    await expect(shown.getByRole("link", { name: "Give", exact: true })).toHaveAttribute("href", `/@${handle}/give`);
    await expect(shown.locator("form[data-bio-message-form]")).toBeVisible();
    // Two services are planned and the same two are also typed: each is read once.
    await expect(shown.locator("[data-bio-services] li")).toHaveCount(2);
    // The cover runs from edge to edge; the first event is the big card; times are said once; every page offers Report.
    expect((await shown.locator("[data-bio-cover]").boundingBox())!.width).toBeGreaterThanOrEqual(await visitor.evaluate(() => document.documentElement.clientWidth));
    await expect(shown.getByRole("link", { name: /Christmas Eve service/ }).locator("[data-slot=card]")).toBeVisible();
    await expect(shown.locator("[data-bio-footer] [data-giving-report]")).toHaveCount(1);
    await expect(shown.locator("[data-bio-places]")).not.toContainText("Midweek prayer");
    await expect(shown.locator("[data-bio-countdown-bar] > div")).toHaveCount(3);
    // Two columns of blocks only where there is room; the courses span both.
    const panel = shown.locator("[data-bio-panel]").first(), columns = await panel.evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(" ").length);
    expect(columns).toBe(width >= 1024 ? 2 : 1);
    const wide = (await shown.locator("[data-bio-catalog]").boundingBox())!.width;
    expect(wide).toBeGreaterThanOrEqual((await panel.boundingBox())!.width - 2);
    await expect(shown.locator("[data-bio-beside] [data-bio-services]")).toHaveCount(width >= 768 ? 1 : 0);
    await settleForAxe(visitor);
    expect((await new AxeBuilder({ page: visitor }).include("[data-bio-page]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
    await fits(visitor);
    if (width === 1440) {
      // The card and its columns stand in the middle as one group, and each column flows on its own: no block waits for its neighbour.
      const card = (await shown.locator("[data-bio-beside]").boundingBox())!, whole = (await panel.boundingBox())!;
      expect(Math.abs((card.x - 24) - (width - (whole.x + whole.width)))).toBeLessThanOrEqual(2);
      const made = (await shown.locator("[data-bio-footer] > span").first().boundingBox())!, report = (await shown.locator("[data-bio-footer] [data-giving-report]").boundingBox())!;
      expect(Math.abs(made.x - (card.x - 24))).toBeLessThanOrEqual(2);
      expect(Math.abs((report.x + report.width) - (whole.x + whole.width))).toBeLessThanOrEqual(2);
      const boxes = await panel.locator(":scope > *:not([data-wide])").evaluateAll((items) => items.map((item) => { const box = item.getBoundingClientRect(); return { x: Math.round(box.x), top: box.top, bottom: box.bottom }; }));
      const gaps = boxes.flatMap((box) => { const next = boxes.filter((other) => other.x === box.x && other.top >= box.bottom).sort((a, b) => a.top - b.top)[0]; return next ? [next.top - box.bottom] : []; });
      const wides = await panel.locator(":scope > [data-wide]").count();
      expect(gaps.filter((gap) => gap > 18).length).toBeLessThanOrEqual(wides * 2);
    }
    await visitor.screenshot({ path: `${shots}/page-${width}-${scheme}.png`, fullPage: true });
  }
  // A page with tabs and no Ways to give block: Give follows the way that is switched on, not the block; the tab bar and Report all the same.
  const now = await (await page.request.get(`${api}/link-in-bio`)).json();
  const plain = now.draft.blocks.filter((item: { type: string }) => item.type !== "giving")
    .map((item: { type: string }) => ["message", "contacts", "locations"].includes(item.type) ? { ...item, tab: "partnership" } : item);
  const again = await ok<{ version: number }>("put", `${api}/link-in-bio`, { version: now.version, definition: { ...now.draft, blocks: plain } });
  await ok("post", `${api}/link-in-bio/publication`, { action: "publish", version: again.version });
  for (const [width, height] of [[390, 844], [768, 1024], [1440, 900]]) {
    await visitor.setViewportSize({ width, height });
    await visitor.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await visitor.goto(`/@${handle}`);
    await expect(visitor.locator("[data-bio-page] [data-slot=tabs-list]")).toBeVisible();
    await expect(visitor.getByRole("link", { name: "Give", exact: true })).toHaveAttribute("href", `/@${handle}/give`);
    await expect(visitor.locator("[data-bio-footer] [data-giving-report]")).toBeVisible();
    await fits(visitor);
    await visitor.screenshot({ path: `${shots}/no-giving-${width}-light.png`, fullPage: true });
  }
  // With no way to give left, there is no Give button.
  expect((await page.request.delete(`${api}/giving/methods/${way.id}`, { headers })).status()).toBeLessThan(300);
  await visitor.goto(`/@${handle}`);
  await expect(visitor.locator("[data-bio-footer] [data-giving-report]")).toBeVisible();
  await expect(visitor.getByRole("link", { name: "Give", exact: true })).toHaveCount(0);
  await ok("post", `${api}/giving/methods`, online);
  await guest.close();

  // The editor's preview knows the same things as the live page: Give and Follow stand in it.
  await page.setViewportSize({ width: 1440, height: 900 });
  const back = await (await page.request.get(`${api}/link-in-bio`)).json();
  await ok("put", `${api}/link-in-bio`, { version: back.version, definition: now.draft });
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  const preview = page.locator("[data-bio-preview] [data-bio-page]").first();
  await expect(preview.getByRole("link", { name: "Give", exact: true })).toBeVisible();
  // The typed service lines give way to the planned services, in the settings too.
  await page.goto(`/workspaces/${tenant}/link-in-bio?step=details`);
  await expect(page.locator('[data-detail="serviceTimes"]')).toContainText("From your services");
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  // As blue in the preview as on the page: the main buttons and the message's own.
  const blue = await preview.getByRole("link", { name: "Give", exact: true }).evaluate((node) => getComputedStyle(node).backgroundColor);
  await expect.poll(() => preview.locator("[data-bio-message-form] [data-button][data-variant=default]").evaluate((node) => getComputedStyle(node).backgroundColor)).toBe(blue);
});
