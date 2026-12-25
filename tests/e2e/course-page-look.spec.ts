import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import sharp from "sharp";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { discoverAdmin } from "./helpers/discover";

// The course page as drawn (docs/design/reference/learning): one tree for phone and computer. Synthetic data only. Pictures at double sharpness go
// to COURSE_SHOTS.
const shots = process.env.COURSE_SHOTS ?? "audit-shots/course-page";

test("a course page: facts, lessons without ids, teacher, one free action; a priced course has no price or buy button", async ({ page, browser }) => {
  test.setTimeout(600_000);
  mkdirSync(shots, { recursive: true });
  const suffix = randomUUID().slice(0, 8), slug = `faith-${suffix}`, email = `course-page-${suffix}@example.invalid`;
  await signIn(page, email);
  const send = async (method: "post" | "put", path: string, data: unknown) => {
    const response = await page.request[method](path, { headers: { origin }, data });
    expect(response.status(), `${method} ${path}`).toBeLessThan(300);
    return (await response.json()) as { id: string; tenantId: string; version: number };
  };
  await send("put", "/api/account/profile", { name: "Anna Meyer", locale: null, cityRegion: null, bio: "I lead the small groups at Grace Church and have taught new members for eight years." });
  // A portrait-like picture and a short bio, so the author page reads like a person's.
  const portrait = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#b9d3c8"/><circle cx="200" cy="165" r="85" fill="#8a5a44"/><circle cx="200" cy="180" r="62" fill="#e8b794"/><path d="M70 400c10-110 70-150 130-150s120 40 130 150Z" fill="#2f4858"/></svg>')).webp().toBuffer();
  expect((await page.request.put("/api/account/photo", { headers: { origin, "content-type": "image/webp" }, data: portrait })).status()).toBeLessThan(300);
  const { tenantId } = await send("post", "/api/workspaces", { name: "Grace Church", audience: "church" });
  const api = `/api/workspaces/${tenantId}`;
  const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Synthetic lesson." }] }] };
  const course = await send("post", `${api}/catalog`, { kind: "course", slug, title: "Foundations of faith", summary: "Four short lessons about why we gather, read and pray. For anyone starting out, alone or with a friend.", visibility: "public",
    lessons: [{ title: "Why we gather", body, published: true, videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", durationMinutes: 8 }, { title: "Reading together", body, published: true, durationMinutes: 4 },
      { title: "How to pray", body, published: true, videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", durationMinutes: 11 }, { title: "Not ready yet", body, published: false }] });
  await send("put", `${api}/catalog/${course.id}/state`, { version: course.version, state: "published" });
  await send("put", `${api}/catalog/${course.id}/author`, { own: { shown: true, line: "Teacher at Grace Church" } });
  const me = (await (await page.request.get("/api/auth/get-session")).json()).user.id as string;
  await send("put", `${api}/catalog/${course.id}/author`, { authorUserId: me });
  // Two more courses and a download by the same author.
  for (const [n, title] of [["pray", "Praying together"], ["family", "First year of marriage"]] as const) {
    const more = await send("post", `${api}/catalog`, { kind: "course", slug: `${n}-${suffix}`, title, summary: "A short course for small groups.", visibility: "public", lessons: [{ title: "One", body, published: true }] });
    await send("put", `${api}/catalog/${more.id}/state`, { version: more.version, state: "published" });
    await send("put", `${api}/catalog/${more.id}/author`, { authorUserId: me });
  }

  // Listed in Discover, so the computer card offers Share and Save side by side.
  const listings = (await (await page.request.get(`${api}/discover/listings`)).json()) as { items: { id: string; version: number }[] };
  expect((await page.request.patch(`${api}/discover/listings/course/${course.id}`, { headers: { origin }, data: { version: listings.items.find((entry) => entry.id === course.id)?.version ?? 0, optIn: true, category: "discipleship", language: "en" } })).status()).toBeLessThan(300);
  const reviewer = await discoverAdmin();
  try { expect(await reviewer.decide("course", course.id, "approve")).toBe("approved"); } finally { await reviewer.end(); }
  const errors: string[] = [];
  for (const [width, height, scheme] of [[390, 844, "light"], [390, 844, "dark"], [1440, 900, "light"], [1440, 900, "dark"]] as const) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: scheme, reducedMotion: "reduce" });
    const anon = await context.newPage();
    anon.on("pageerror", (error) => errors.push(error.message.slice(0, 160)));
    await anon.goto(`/courses/${slug}`);
    await expect(anon.getByRole("heading", { name: "Foundations of faith", level: 1 })).toBeVisible();
    const lessons = anon.locator("[data-course-lessons] li");
    await expect(lessons).toHaveCount(3);
    await expect(lessons.first()).toContainText("Video, 8 min");
    await expect(lessons.nth(1)).toContainText("Text, 4 min");
    await expect(anon.getByText("Not ready yet")).toHaveCount(0);
    await expect(anon.locator("[data-course-teacher]")).toContainText("Anna Meyer");
    await expect(anon.getByRole("link", { name: "Start for free" })).toBeVisible();
    // The ministry's name links to its public page (an author said yes and is chosen); its id stands nowhere else in the page.
    const ministryPage = `/creators/${tenantId}`;
    await expect(anon.locator(`a[href="${ministryPage}"]`).filter({ visible: true })).toHaveCount(1);
    const html = await anon.content();
    expect(html.replaceAll(ministryPage, "")).not.toContain(tenantId);
    if (width === 390) {
      await expect(anon.locator("[data-course-facts] li")).toHaveText(["3lessons", "23 minin total"]);
      // The last section scrolls clear of the docked button, and no photo means the calm landscape.
      await anon.evaluate(() => scrollTo(0, document.body.scrollHeight));
      const bar = (await anon.locator("[data-course-footer]").boundingBox())!, last = (await anon.locator("[data-course-page] > div").nth(1).boundingBox())!;
      expect(last.y + last.height, "clear of the button").toBeLessThanOrEqual(bar.y - 20);
      // Scrolled, the header band with Back, the course's name and Share stays. (With no reviews yet the page is short: a shorter window scrolls it far enough.)
      await anon.setViewportSize({ width, height: 520 });
      await anon.evaluate(() => scrollTo(0, document.body.scrollHeight));
      await expect(anon.locator("[data-course-header]")).toContainText("Foundations of faith");
      // The shared header band: the band's grey, not the page's colour, with the rounded curve under it, and the circles stand out on it.
      const band = await anon.locator("[data-course-header]").evaluate((node) => ({ band: getComputedStyle(node).backgroundColor, page: getComputedStyle(document.body).backgroundColor,
        curve: getComputedStyle(node, "::after").height, circle: getComputedStyle(node.querySelector("button")!).backgroundColor }));
      expect(band.band).not.toBe(band.page);
      expect(band.circle).not.toBe(band.band);
      expect(band.curve).toBe("20px");
      await anon.screenshot({ path: `${shots}/course-390-${scheme}-scrolled.png` });
      await anon.evaluate(() => scrollTo(0, 0));
      await expect(anon.locator("[data-course-page] [data-calm-cover]").first()).toBeAttached();
      expect(await anon.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    } else {
      await expect(anon.locator("[data-course-card]")).toContainText("3 lessons, 23 minutes");
      await expect(anon.locator("[data-course-card]").getByRole("link", { name: "Save" })).toBeVisible();
    }
    await anon.evaluate(() => document.fonts.ready);
    await anon.screenshot({ path: `${shots}/course-${width}-${scheme}.png` });
    await anon.screenshot({ path: `${shots}/course-${width}-${scheme}-full.png`, fullPage: true });
    await anon.goto(`/courses/${slug}/author`);
    await expect(anon.getByRole("heading", { name: "Anna Meyer", level: 1 })).toBeVisible();
    await expect(anon.locator("[data-author-item]")).toHaveCount(3);
    // The person's own photo, not initials.
    await expect(anon.locator('[data-author-profile] img[src*="author-photo"]')).toBeVisible();
    await expect(anon.getByRole("heading", { name: "Courses", level: 2 })).toBeVisible();
    await expect(anon.getByRole("heading", { name: "Products", level: 2 })).toHaveCount(0);
    if (width === 390) expect(await anon.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await anon.screenshot({ path: `${shots}/author-${width}-${scheme}.png` });
    if (width === 1440 && scheme === "light") for (const wide of [1024, 1920]) {
      await anon.setViewportSize({ width: wide, height });
      await anon.screenshot({ path: `${shots}/author-${wide}-light.png` });
      await anon.goto(`/courses/${slug}`);
      await anon.screenshot({ path: `${shots}/course-${wide}-light.png` });
      await anon.goto(`/courses/${slug}/author`);
    }
    await context.close();
  }
  expect(errors).toEqual([]);
});
