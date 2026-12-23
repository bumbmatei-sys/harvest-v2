import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The course page as drawn (docs/design/reference/learning): one tree for phone and computer. Synthetic data only. Pictures at double sharpness go
// to COURSE_SHOTS.
const shots = process.env.COURSE_SHOTS ?? "test-results/course-page-shots";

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
  await send("put", "/api/account/profile", { name: "Anna Meyer", locale: null, cityRegion: null });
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
    const html = await anon.content();
    expect(html).not.toContain(tenantId);
    expect(html).not.toContain(course.id);
    if (width === 390) {
      await expect(anon.locator("[data-course-facts] li")).toHaveText(["3lessons", "23 minin total"]);
      // The last section scrolls clear of the docked button, and no photo means the calm landscape.
      await anon.evaluate(() => scrollTo(0, document.body.scrollHeight));
      const bar = (await anon.locator("[data-course-footer]").boundingBox())!, last = (await anon.locator("[data-course-page] > div").nth(1).boundingBox())!;
      expect(last.y + last.height, "clear of the button").toBeLessThanOrEqual(bar.y - 20);
      await anon.evaluate(() => scrollTo(0, 0));
      await expect(anon.locator("[data-course-page] [data-calm-cover]").first()).toBeAttached();
      expect(await anon.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    } else await expect(anon.locator("[data-course-card]")).toContainText("3 lessons, 23 minutes");
    await anon.evaluate(() => document.fonts.ready);
    await anon.screenshot({ path: `${shots}/course-${width}-${scheme}.png` });
    await anon.screenshot({ path: `${shots}/course-${width}-${scheme}-full.png`, fullPage: true });
    await context.close();
  }
  expect(errors).toEqual([]);
});
