import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Founder feedback, 6 Dec 2026: the lesson views (Overview with Scripture, Outline, Notes), the side panel's About tab, the lesson editor's Scripture and
// Outline fields (0212), and the free app's shell (rail on desktop, top bar and dock on phones) on the lesson, landing and account pages.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const shots = process.env.LEARNER_TABS_SHOTS ?? "docs/screenshots/learner-tabs";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const hydrated = (page: Page) => page.waitForFunction(() => { const field = document.querySelector("input,textarea,select,button"); return !!field && Object.keys(field).some((key) => key.startsWith("__reactProps")); });

/** The video site's page is answered by the test: nothing leaves the machine, and its own markup is not checked here. */
const noVideoSite = (page: Page) => page.context().route(/youtube(-nocookie)?\.com/, (route) => route.fulfill({ contentType: "text/html", body: '<!doctype html><html lang="en"><title>Video</title><body style="background:#fff;color:#000"><p>Video</p></body></html>' }));

async function check(page: Page, name: string, width: number, scheme: string) {
  await page.mouse.move(0, 0);
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${scheme} scrolls sideways`).toBe(true);
}
/** The first lesson's text, Scripture and Outline (the first lesson opens by itself). */
async function openLesson(page: Page) {
  // Phones: a lesson row of the course builder opens the lesson's own screen.
  if (page.viewportSize()!.width < 1024) { await page.locator("[data-builder-open]").first().click(); return; }
  const edit = page.locator("[data-lesson]").first().getByRole("button", { name: "Edit lesson" });
  if (await edit.isVisible()) await edit.click();
}
async function openStep(page: Page, name: string) {
  if (page.viewportSize()!.width < 1024) {
    // Phones (M8): the course and download editor's numbered rail.
    await page.locator("[data-layout=rail]").getByRole("button", { name: new RegExp(`^${name}\\b`) }).click();
  } else await page.getByRole("navigation", { name: "Steps", exact: true }).getByRole("button", { name: new RegExp(`^${name}\\b`) }).click();
}

test("lesson views, the About tab, Scripture and Outline in the editor, and the free app shell", async ({ page: owner, browser }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  await noVideoSite(owner);
  await signIn(owner);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const slug = `psalms-${Date.now().toString(36)}`;
  const created = await (await owner.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "course", slug, title: "Walking through the Psalms",
    summary: "Six weeks praying the Psalms together.", visibility: "unlisted", sections: [{ title: "Week one", lessons: [
      { title: "The shepherd", body: body("God leads and restores."), published: true, videoUrl: "https://youtu.be/dQw4w9WgXcQ",
        scripture: "Psalm 23:1-3\nThe Lord is my shepherd; I shall not want.", outline: ["Green pastures", "Still waters", "Paths of righteousness"] },
      { title: "Be still", body: body("Rest in God."), published: true },
    ] }] } })).json() as { id: string; version: number };
  expect((await owner.request.put(`/api/workspaces/${tenant}/catalog/${created.id}/state`, { headers: { origin }, data: { version: created.version, state: "published" } })).status()).toBe(200);

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }), learner = await context.newPage();
  await noVideoSite(learner);
  learner.on("pageerror", (error) => errors.push(error.message));
  await signIn(learner);
  expect((await learner.request.post(`/api/catalog/${slug}/enrolment`, { headers: { origin } })).status()).toBe(200);
  const { lessons } = await (await learner.request.get(`/api/catalog/${slug}/content`)).json() as { lessons: { id: string }[] };
  const first = `/courses/${slug}/learn?lesson=${lessons[0].id}`, second = `/courses/${slug}/learn?lesson=${lessons[1].id}`;

  // Video lesson: the views under the player; Overview has the text and the Scripture.
  await learner.goto(first);
  const article = learner.locator("article[data-lesson-kind=video]");
  const views = article.getByRole("navigation", { name: "Lesson" });
  await expect(views.getByRole("link")).toHaveText(["Overview", "Outline", "Notes"]);
  await expect(views.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  await expect(article.locator("[data-lesson-scripture]")).toContainText("The Lord is my shepherd");
  await expect(article.getByText("God leads and restores.")).toBeVisible();
  // Then complete, previous and next, and the ministry, in that order; no About block in the main column.
  const order = await article.evaluate((root) => ["[data-lesson-view]", "[data-lesson-complete]", "a[href*='learn?lesson=']:not([data-phone-page-button])", "[data-course-host]"]
    .map((selector) => root.querySelector(selector)?.getBoundingClientRect().top ?? -1));
  expect(order.every((top, at) => top >= 0 && (at === 0 || top >= order[at - 1]))).toBe(true);
  await expect(article.locator("[data-course-about]")).toHaveCount(0);
  // Outline and Notes.
  await views.getByRole("link", { name: "Outline" }).click();
  await expect(learner).toHaveURL(/view=outline/);
  await expect(article.locator("[data-lesson-outline] li")).toHaveText(["Green pastures", "Still waters", "Paths of righteousness"]);
  await views.getByRole("link", { name: "Notes" }).click();
  await expect(article.getByRole("heading", { name: "My notes" })).toBeVisible();
  await expect(article.locator("[data-lesson-scripture]")).toHaveCount(0);
  // The side panel: Lessons, Resources, About (the course description).
  const aside = learner.locator("aside");
  await expect(aside.getByRole("tab")).toHaveText(["Lessons", "Resources", "About"]);
  await aside.getByRole("tab", { name: "About" }).click();
  await expect(aside.locator("[data-course-about]")).toContainText("Six weeks praying the Psalms together.");
  // The free app's rail on desktop, with Library current.
  const rail = learner.getByRole("navigation", { name: "Harvest" });
  await expect(rail.getByRole("link", { name: "Library" })).toHaveAttribute("aria-current", "page");

  // Reading lesson with no outline or Scripture: Overview and Notes only.
  await learner.goto(`${second}&view=outline`);
  const reading = learner.locator("article[data-lesson-kind=text]");
  await expect(reading.getByRole("navigation", { name: "Lesson" }).getByRole("link")).toHaveText(["Overview", "Notes"]);
  await expect(reading.locator("[data-lesson-view=overview]")).toBeVisible();
  await expect(reading.locator("[data-lesson-scripture]")).toHaveCount(0);
  await expect(reading.locator("[data-course-host]")).toContainText("Grace Church");

  // The rail on the landing page and the account pages.
  for (const [path, current] of [[`/courses/${slug}`, "Library"], ["/account/learning", "Library"], ["/account/notes", "Notes"], ["/account/communities", "Connect"]] as const) {
    await learner.goto(path);
    await expect(learner.getByRole("navigation", { name: "Harvest" }).getByRole("link", { name: current })).toHaveAttribute("aria-current", "page");
  }

  // The editor: Scripture and Outline under the lesson text.
  const editor = `/workspaces/${tenant}/products/${created.id}`;
  await owner.goto(editor);
  await hydrated(owner);
  await openStep(owner, "Lessons");
  await openLesson(owner);
  await expect(owner.getByRole("textbox", { name: "Scripture", exact: true })).toHaveValue("Psalm 23:1-3\nThe Lord is my shepherd; I shall not want.");
  await expect(owner.getByRole("textbox", { name: "Outline", exact: true })).toHaveValue("Green pastures\nStill waters\nPaths of righteousness");

  // Phones (FA-6): the lesson is a full-screen detail view with its own back bar (no top bar pill and no dock); the views stay 44px tall.
  await learner.setViewportSize({ width: 390, height: 844 });
  await learner.goto(first);
  await expect(learner.locator("[data-phone-lesson]")).toBeVisible();
  await expect(learner.locator("[data-phone-dock]")).toHaveCount(0);
  await expect(learner.locator("[data-free-phone-header]")).toHaveCount(0);
  const pill = await learner.locator("[data-phone-lesson]").getByRole("navigation", { name: "Lesson" }).boundingBox();
  expect(pill!.height).toBeGreaterThanOrEqual(44);

  const screens: [string, Page, string, () => Promise<void>][] = [
    ["lesson-overview", learner, first, async () => { await expect(learner.locator("[data-lesson-scripture]")).toBeVisible(); }],
    ["lesson-outline", learner, `${first}&view=outline`, async () => { await expect(learner.locator("[data-lesson-outline]")).toBeVisible(); }],
    ["lesson-notes", learner, `${first}&view=notes`, async () => { await expect(learner.getByRole("heading", { name: "My notes" })).toBeVisible(); }],
    ["lesson-reading", learner, second, async () => { await expect(learner.locator("article[data-lesson-kind=text] [data-lesson-view]")).toBeVisible(); }],
    ["lesson-about", learner, first, async () => {
      await hydrated(learner);
      // Phones (FA-6): About is a view of the course screen.
      if (learner.viewportSize()!.width < 1024) { await learner.goto(`/courses/${slug}/learn?view=about`); await expect(learner.locator("[data-course-about]:visible")).toBeVisible(); return; }
      await learner.getByRole("tab", { name: "About" }).click();
      await expect(learner.locator("[data-course-about]:visible")).toBeVisible();
    }],
    ["landing-signed-in", learner, `/courses/${slug}`, async () => { await expect(learner.locator(learner.viewportSize()!.width < 1024 ? "[data-catalog-phone]" : "[data-slot=catalog-landing]")).toBeVisible(); }],
    ["my-learning", learner, "/account/learning", async () => { await expect(learner.locator("[data-slot=my-courses]:visible, [data-learning-phone]:visible").first()).toBeVisible(); }],
    ["my-notes", learner, "/account/notes", async () => { await expect(learner.viewportSize()!.width < 1024 ? learner.locator("[data-my-notes-phone]") : learner.getByRole("heading", { name: "Notes", exact: true, level: 1 })).toBeVisible(); }],
    ["editor-lesson-fields", owner, editor, async () => {
      await hydrated(owner);
      const phone = owner.viewportSize()!.width < 1024;
      if (!phone) await openStep(owner, "Lessons");
      await openLesson(owner);
      // Phones: Outline is a row under the text that opens its field.
      if (phone) await owner.locator("[data-lesson-settings]").getByRole("button", { name: /^Outline/ }).click();
      await expect(owner.getByRole("textbox", { name: "Outline" })).toBeVisible();
    }],
  ];
  for (const scheme of ["light", "dark"] as const) for (const [width, height] of [[1280, 900], [390, 844]] as const) for (const [name, page, path, ready] of screens) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    await page.goto(path);
    // Phones (FA-6): the learner chooses its phone screen once hydrated; wait for it so the checks see the phone screen, not the server markup.
    if (width < 1024 && /\/learn(\?|$)/.test(path)) await expect(page.locator("[data-phone-lesson], [data-phone-course]").first()).toBeVisible();
    await ready();
    await check(page, name, width, scheme);
    await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, fullPage: true });
  }
  await context.close();
  expect(errors).toEqual([]);
});
