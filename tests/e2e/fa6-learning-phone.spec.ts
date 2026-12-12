import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// FA-6 (Harvest Mobile, free app): Learning list, course and lesson screens as native phone screens below 1024px; desktop keeps the academy page and
// the course learner. Synthetic data only.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const shots = process.env.FA6_SHOTS ?? "docs/screenshots/fa6-learning";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const hydrated = (page: Page) => page.waitForFunction(() => { const field = document.querySelector("main button, main a"); return !!field && Object.keys(field).some((key) => key.startsWith("__reactProps")); });

async function check(page: Page, name: string, width: number, scheme: string) {
  await page.mouse.move(0, 0);
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${scheme} scrolls sideways`).toBe(true);
  if (width < 1024) {
    // Every link and button is at least 44px tall (page pills draw 30px with a 44px tap area, checked on their row).
    const small = await page.locator("main a:visible, main button:visible").evaluateAll((nodes) => nodes
      .filter((node) => !node.hasAttribute("data-phone-page-button"))
      .map((node) => [node.textContent?.trim() || node.getAttribute("aria-label"), node.getBoundingClientRect().height] as const).filter(([, height]) => height < 44));
    expect(small, `${name} ${width} ${scheme} small targets`).toEqual([]);
    for (const box of await page.locator("main nav:has([data-phone-page-button])").evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height)))
      expect(box, `${name} pill row`).toBeGreaterThanOrEqual(44);
  }
}

test("FA-6: Learning list, course and lesson as phone screens; desktop unchanged", async ({ page: owner, browser }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  await signIn(owner);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const stamp = Date.now().toString(36), faith = `faith-${stamp}`, first = `first-${stamp}`;
  const course = async (slug: string, title: string, summary: string, lessons: Record<string, unknown>[]) => {
    const created = await (await owner.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "course", slug, title, summary, visibility: "unlisted",
      sections: [{ title: "", lessons: lessons.map((lesson) => ({ published: true, ...lesson })) }] } })).json() as { id: string; version: number };
    expect((await owner.request.put(`/api/workspaces/${tenant}/catalog/${created.id}/state`, { headers: { origin }, data: { version: created.version, state: "published" } })).status()).toBe(200);
  };
  await course(faith, "Foundations of faith", "Build a steady foundation through Scripture, prayer and everyday practice.", [
    { title: "A foundation of faith", body: body("Faith begins with trust."), scripture: "Psalm 23:1\nThe Lord is my shepherd; I shall not want.", outline: ["Trust", "Rest"] },
    { title: "Building a rhythm of prayer", body: body("Prayer makes room for honesty."), videoUrl: "https://youtu.be/dQw4w9WgXcQ" },
    { title: "Serving in everyday life", body: body("Small acts of love.") },
  ]);
  await course(first, "First steps", "", [{ title: "Welcome", body: body("Welcome.") }]);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" }), learner = await context.newPage();
  learner.on("pageerror", (error) => errors.push(error.message));
  await signIn(learner);
  for (const slug of [first, faith]) expect((await learner.request.post(`/api/catalog/${slug}/enrolment`, { headers: { origin } })).status()).toBe(200);
  const lessonsOf = async (slug: string) => (await (await learner.request.get(`/api/catalog/${slug}/content`)).json() as { lessons: { id: string }[] }).lessons;
  const [one, two, three] = await lessonsOf(faith), [welcome] = await lessonsOf(first);
  for (const [slug, id] of [[faith, one.id], [first, welcome.id]])
    expect((await learner.request.put(`/api/catalog/${slug}/lessons/${id}/progress`, { headers: { origin }, data: { completed: true } })).status()).toBe(200);
  expect((await learner.request.put(`/api/catalog/${faith}/lessons/${one.id}/note`, { headers: { origin }, data: { body: "Trust comes first." } })).status()).toBe(200);
  const learn = `/courses/${faith}/learn`;

  // Learning list on a phone: counts, the course to pick up, filters, search and a row whose lessons open in place.
  await learner.goto("/account/learning");
  await hydrated(learner);
  const list = learner.locator("[data-learning-phone]");
  await expect(list.locator("[data-learning-stats]")).toHaveText(/2 courses\s*2 lessons completed\s*1 finished/);
  await expect(list.locator("[data-learning-resume]")).toContainText("Foundations of faith");
  await expect(list.locator("[data-learning-resume]")).toHaveAttribute("href", `${learn}?lesson=${two.id}`);
  await expect(learner.locator("[data-slot=my-courses]")).toBeHidden();
  await expect(list.locator("[data-learning-course]")).toHaveCount(2);
  await list.getByRole("button", { name: "Completed" }).click();
  await expect(list.locator("[data-learning-course]")).toHaveCount(1);
  await expect(list.locator(`[data-learning-course="${first}"]`)).toBeVisible();
  await list.getByRole("button", { name: "All" }).click();
  await list.getByRole("searchbox", { name: "Search your learning" }).fill("foundations");
  await expect(list.locator("[data-learning-course]")).toHaveCount(1);
  const row = list.locator(`[data-learning-course="${faith}"]`);
  await expect(row).toContainText("1 of 3 lessons · In progress");
  await row.getByRole("button", { name: /3 lessons/ }).click();
  await expect(row.locator("[data-preview-lesson]")).toHaveText([/A foundation of faith/, /Building a rhythm of prayer/, /Serving in everyday life/]);
  await expect(row.getByRole("link", { name: "Continue Foundations of faith" })).toHaveAttribute("href", `${learn}?lesson=${two.id}`);
  await expect(learner.locator("[data-phone-dock]")).toBeVisible();

  // Course screen: full screen with a back button, no dock; progress, lesson rows, notes and Continue learning.
  await learner.goto(learn);
  await hydrated(learner);
  const courseScreen = learner.locator("[data-phone-course]");
  await expect(courseScreen.getByRole("heading", { level: 1 })).toHaveText("Foundations of faith");
  await expect(learner.locator("[data-phone-dock]")).toHaveCount(0);
  await expect(learner.locator("[data-free-phone-header]")).toHaveCount(0);
  await expect(courseScreen.locator("[data-phone-course-progress]")).toContainText("1 of 3 lessons complete");
  await expect(courseScreen.locator("[data-lesson-row]")).toHaveCount(3);
  await expect(courseScreen.locator("[data-lesson-row]").nth(1)).toContainText("Video");
  await expect(courseScreen.locator("[data-phone-course-notes]")).toContainText("Trust comes first.");
  await expect(courseScreen.locator("[data-phone-course-footer] a")).toHaveAttribute("href", `${learn}?lesson=${two.id}`);
  await courseScreen.getByRole("link", { name: "About" }).click();
  await expect(learner).toHaveURL(/view=about/);
  await expect(courseScreen.locator("[data-course-host]")).toContainText("Grace Church");
  await courseScreen.getByRole("button", { name: "Back to your learning" }).click();
  await expect(learner).toHaveURL(/\/account\/learning$/);

  // Lesson screen: Lesson 2 of 3, the lesson list, the views, and previous, Mark complete and next at the bottom.
  await learner.goto(`${learn}?lesson=${two.id}`);
  await hydrated(learner);
  const lesson = learner.locator("[data-phone-lesson]");
  await expect(lesson.getByTestId("phone-detail-header")).toContainText("Lesson 2 of 3");
  await expect(lesson.getByRole("heading", { level: 1 })).toHaveText("Building a rhythm of prayer");
  await expect(lesson.locator("[data-lesson-video-facade]")).toBeVisible();
  await expect(lesson.getByRole("navigation", { name: "Lesson" }).getByRole("link")).toHaveText(["Lesson", "Notes"]);
  const footer = lesson.locator("[data-phone-lesson-footer]");
  await expect(footer.getByRole("link", { name: "Previous lesson" })).toHaveAttribute("href", `${learn}?lesson=${one.id}`);
  await expect(footer.getByRole("link", { name: "Next lesson" })).toHaveAttribute("href", `${learn}?lesson=${three.id}`);
  await footer.getByRole("button", { name: "Mark complete" }).click();
  await expect(footer.getByRole("button", { name: "Completed" })).toHaveAttribute("aria-pressed", "true");
  await lesson.getByRole("button", { name: "Lessons" }).click();
  await expect(learner.locator("[data-lesson-list-drawer] [data-lesson-link]")).toHaveCount(3);
  await learner.keyboard.press("Escape");
  await lesson.getByTestId("phone-detail-back").click();
  await expect(learner).toHaveURL(new RegExp(`${learn}$`));
  await expect(learner.locator("[data-phone-course-progress]")).toContainText("2 of 3 lessons complete");

  // Desktop (1440) is unchanged: the academy cards and table, and the course learner with its side panel; no phone screens.
  await learner.setViewportSize({ width: 1440, height: 900 });
  await learner.goto("/account/learning");
  await expect(learner.locator("[data-slot=my-courses] table")).toBeVisible();
  await expect(learner.locator("[data-learning-phone]")).toBeHidden();
  await learner.goto(learn);
  await hydrated(learner);
  await expect(learner.locator("aside").getByRole("tab")).toHaveText(["Lessons", "Resources", "About"]);
  await expect(learner.locator("[data-phone-course], [data-phone-lesson]")).toHaveCount(0);

  const screens: [string, string, () => Promise<void>][] = [
    ["learning", "/account/learning", async () => { await expect(learner.locator("[data-learning-phone]:visible, [data-slot=my-courses]:visible").first()).toBeVisible(); }],
    ["learning-expanded", "/account/learning", async () => {
      if (learner.viewportSize()!.width >= 1024) return;
      await hydrated(learner);
      await learner.locator(`[data-learning-course="${faith}"]`).getByRole("button", { name: /3 lessons/ }).click();
      await expect(learner.locator("[data-preview-lesson]")).toHaveCount(3);
    }],
    ["course", learn, async () => { await hydrated(learner); await expect(learner.locator("[data-phone-course], article").first()).toBeVisible(); }],
    ["course-about", `${learn}?view=about`, async () => { await hydrated(learner); await expect(learner.locator("[data-phone-course], article").first()).toBeVisible(); }],
    ["course-resources", `${learn}?view=resources`, async () => { await hydrated(learner); await expect(learner.locator("[data-phone-course], article").first()).toBeVisible(); }],
    ["lesson-reading", `${learn}?lesson=${one.id}`, async () => { await hydrated(learner); await expect(learner.locator("[data-lesson-scripture]")).toBeVisible(); }],
    ["lesson-outline", `${learn}?lesson=${one.id}&view=outline`, async () => { await hydrated(learner); await expect(learner.locator("[data-lesson-outline]")).toBeVisible(); }],
    ["lesson-video", `${learn}?lesson=${two.id}`, async () => { await hydrated(learner); await expect(learner.locator("[data-lesson-video-facade]")).toBeVisible(); }],
    ["lesson-notes", `${learn}?lesson=${one.id}&view=notes`, async () => { await hydrated(learner); await expect(learner.getByRole("heading", { name: "My notes" })).toBeVisible(); }],
  ];
  for (const scheme of ["light", "dark"] as const) for (const [width, height] of [[390, 844], [360, 780], [1440, 900]] as const) for (const [name, path, ready] of screens) {
    if (width === 1440 && name === "learning-expanded") continue;
    await learner.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await learner.setViewportSize({ width, height });
    await learner.goto(path);
    await ready();
    if (width < 1024) await expect(learner.locator("[data-phone-course], [data-phone-lesson], [data-learning-phone]").first()).toBeVisible();
    await check(learner, name, width, scheme);
    await learner.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, fullPage: width >= 1024 || name.startsWith("learning") });
  }
  await context.close();
  expect(errors).toEqual([]);
});
