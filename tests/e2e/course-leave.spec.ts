import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// "Leave course" (0389), phone and computer. Synthetic data only.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "docs/screenshots/course-leave";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const hydrated = (page: Page) => page.waitForFunction(() => { const field = document.querySelector("main button, main a"); return !!field && Object.keys(field).some((key) => key.startsWith("__reactProps")); });

async function check(page: Page, name: string) {
  await page.mouse.move(0, 0);
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, name).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} scrolls sideways`).toBe(true);
}

test("a learner leaves a course from its menu, and gets their progress back on joining again", async ({ page: owner, browser }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  await signIn(owner);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const slug = `leave-${Date.now().toString(36)}`, learn = `/courses/${slug}/learn`;
  const created = await (await owner.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "course", slug, title: "Walking with God", visibility: "unlisted",
    sections: [{ title: "", lessons: [{ title: "Prayer", body: body("Talk with God."), published: true }, { title: "Scripture", body: body("Read daily."), published: true }] }] } })).json() as { id: string; version: number };
  expect((await owner.request.put(`/api/workspaces/${tenant}/catalog/${created.id}/state`, { headers: { origin }, data: { version: created.version, state: "published" } })).status()).toBe(200);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" }), learner = await context.newPage();
  learner.on("pageerror", (error) => errors.push(error.message));
  await signIn(learner);
  const join = async () => expect((await learner.request.post(`/api/catalog/${slug}/enrolment`, { headers: { origin } })).status()).toBe(200);
  await join();
  const [first] = (await (await learner.request.get(`/api/catalog/${slug}/content`)).json() as { lessons: { id: string }[] }).lessons;
  expect((await learner.request.put(`/api/catalog/${slug}/lessons/${first.id}/progress`, { headers: { origin }, data: { completed: true } })).status()).toBe(200);

  for (const [width, height] of [[1280, 900], [390, 844]]) for (const scheme of ["light", "dark"] as const) {
    await learner.setViewportSize({ width, height });
    await learner.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await learner.goto(learn);
    await hydrated(learner);
    const more = learner.locator("[data-course-more]:visible");
    await expect(more).toHaveCount(1);
    await expect.poll(async () => (await more.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await more.click();
    const item = learner.getByRole("menuitem", { name: "Leave course" });
    await expect.poll(async () => (await item.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await learner.screenshot({ path: `${shots}/menu-${width}-${scheme}.png`, animations: "disabled" });
    await item.click();
    const ask = learner.getByRole("alertdialog");
    await expect(ask).toContainText("Leave this course?");
    await expect(ask).toContainText("Your progress is kept.");
    await check(learner, `ask ${width} ${scheme}`);
    await learner.screenshot({ path: `${shots}/ask-${width}-${scheme}.png`, animations: "disabled" });
    await ask.getByRole("button", { name: "Cancel" }).click();
    await expect(ask).toHaveCount(0);
  }

  // Leaving on a phone: back to My learning, without the course; its lessons no longer open.
  await learner.locator("[data-course-more]:visible").click();
  await learner.getByRole("menuitem", { name: "Leave course" }).click();
  await learner.getByRole("alertdialog").getByRole("button", { name: "Leave course" }).click();
  await expect(learner).toHaveURL(/\/account\/learning$/);
  await expect(learner.getByText("Walking with God")).toHaveCount(0);
  expect((await learner.request.get(`/api/catalog/${slug}/content`)).status()).toBe(404);

  await join();
  await learner.goto(learn);
  await expect(learner.locator("[data-phone-course-progress]")).toContainText("1 of 2 lessons complete");
  // Once it has a price it cannot be joined again, and the question says so.
  expect((await owner.request.put(`/api/workspaces/${tenant}/catalog/${created.id}/landing`, { headers: { origin }, data: { version: 0, subtitle: "", body: body("What you will learn"),
    included: [], aboutHeading: "", aboutBody: "", aboutPhotoId: null, faq: [], ctaQuote: "", ctaLabel: "", price: { cents: 4900, currency: "USD" }, sale: null } })).status()).toBe(200);
  await learner.goto(learn);
  await hydrated(learner);
  await learner.locator("[data-course-more]:visible").click();
  await learner.getByRole("menuitem", { name: "Leave course" }).click();
  await expect(learner.getByRole("alertdialog")).toContainText("you can't join this course again");
  expect(errors).toEqual([]);
  await context.close();
});
