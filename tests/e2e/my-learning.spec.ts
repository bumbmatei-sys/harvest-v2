import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// My learning (0211): Library > Learning lists the signed-in person's own courses with real counts; an empty state when there are none.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const shots = process.env.MY_LEARNING_SHOTS ?? process.env.COURSE_COVER_SHOTS ?? "docs/screenshots/my-learning";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

async function check(page: Page, name: string, width: number, scheme: string) {
  await page.mouse.move(0, 0);
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${scheme} scrolls sideways`).toBe(true);
  if (width < 1024) {
    // Every link and button in the page body is at least 44px tall on a phone.
    const small = await page.locator("main a:visible, main button:visible").evaluateAll((nodes) =>
      nodes.map((node) => [node.textContent?.trim(), node.getBoundingClientRect().height] as const).filter(([, height]) => height < 44));
    expect(small, `${name} ${width} ${scheme} small targets`).toEqual([]);
  }
}

test("Library > Learning lists the person's own courses with real counts, and an empty state when there are none", async ({ page: owner, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  await signIn(owner);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const stamp = Date.now().toString(36);
  const course = async (slug: string, title: string, lessons: string[]) => {
    const created = await (await owner.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "course", slug, title, visibility: "unlisted",
      sections: [{ title: "Week one", lessons: lessons.map((name) => ({ title: name, body: body(name), published: true })) }] } })).json() as { id: string; version: number };
    expect((await owner.request.put(`/api/workspaces/${tenant}/catalog/${created.id}/state`, { headers: { origin }, data: { version: created.version, state: "published" } })).status()).toBe(200);
  };
  const walk = `walk-${stamp}`, pray = `pray-${stamp}`, done = `done-${stamp}`;
  await course(walk, "Walking with God", ["Prayer", "Scripture", "Community"]);
  await course(pray, "Learning to pray", ["Listening", "Asking", "Thanks", "Rest"]);
  await course(done, "First steps", ["Welcome"]);

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }), learner = await context.newPage();
  learner.on("pageerror", (error) => errors.push(error.message));
  await signIn(learner);
  // Before any enrolment: the empty state, with a way to find courses.
  await learner.goto("/account/learning");
  await expect(learner.getByRole("heading", { name: "Your learning", level: 1 })).toBeVisible();
  await expect(learner.getByRole("heading", { name: "No courses yet" })).toBeVisible();
  await expect(learner.getByRole("link", { name: "Explore courses" })).toHaveAttribute("href", "/discover?type=course");

  for (const slug of [done, pray, walk]) expect((await learner.request.post(`/api/catalog/${slug}/enrolment`, { headers: { origin } })).status()).toBe(200);
  const complete = async (slug: string, count: number) => {
    const { lessons } = await (await learner.request.get(`/api/catalog/${slug}/content`)).json() as { lessons: { id: string }[] };
    for (const lesson of lessons.slice(0, count))
      expect((await learner.request.put(`/api/catalog/${slug}/lessons/${lesson.id}/progress`, { headers: { origin }, data: { completed: true } })).status()).toBe(200);
    return lessons;
  };
  await complete(done, 1);
  const walkLessons = await complete(walk, 2);

  await learner.goto("/account/learning");
  // Continue learning: the unfinished courses, the most recently active first, each opening its next lesson.
  const path = learner.locator("[data-slot=learning-path]");
  await expect(path.getByRole("link")).toHaveCount(2);
  await expect(path.getByRole("link").first()).toContainText("Walking with God");
  await expect(path.getByRole("link").first()).toHaveAttribute("href", `/courses/${walk}/learn?lesson=${walkLessons[2].id}`);
  await expect(path.getByText("2 of 3 lessons completed")).toBeVisible();
  // Progress: average of 67%, 0% and 100% is 56%; one in progress, one completed.
  const stats = learner.locator("[data-slot=progress-statistics]");
  await expect(stats.locator("[data-average-completion]")).toHaveText("56%");
  // Your courses: one row each, with Start, Continue or Review.
  const table = learner.locator("[data-slot=my-courses] table");
  await expect(table.getByRole("row")).toHaveCount(4);
  await expect(table.getByRole("link", { name: "Continue Walking with God" })).toBeVisible();
  await expect(table.getByRole("link", { name: "Start Learning to pray" })).toBeVisible();
  await expect(table.getByRole("link", { name: "Review First steps" })).toHaveAttribute("href", `/courses/${done}/learn`);

  // Phones: the free app's Library tab with the Learning pill, and the phone list (FA-6) with one row per course.
  await learner.setViewportSize({ width: 390, height: 844 });
  await learner.reload();
  const dock = learner.locator("[data-phone-dock]");
  await expect(dock.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Library" })).toHaveAttribute("aria-current", "page");
  await expect(learner.locator("[data-free-phone-header]").getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "My learning" })).toHaveAttribute("aria-current", "page");
  await expect(learner.locator("[data-learning-course]")).toHaveCount(3);
  await expect(learner.locator(`[data-learning-course="${walk}"]`)).toContainText("2 of 3 lessons · In progress");
  await expect(table).toBeHidden();

  // The owner, who has no enrolment, sees the empty state.
  const screens: [string, Page, () => Promise<void>][] = [
    ["my-learning", learner, async () => { await expect(learner.locator("[data-slot=my-courses]:visible, [data-learning-phone]:visible").first()).toBeVisible(); }],
    ["my-learning-empty", owner, async () => { await expect(owner.getByRole("heading", { name: "No courses yet" })).toBeVisible(); }],
  ];
  for (const scheme of ["light", "dark"] as const) for (const [width, height] of [[1280, 900], [390, 844]] as const) for (const [name, page, ready] of screens) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    await page.goto("/account/learning");
    await ready();
    await check(page, name, width, scheme);
    await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, fullPage: true });
  }
  await context.close();
  expect(errors).toEqual([]);
});
