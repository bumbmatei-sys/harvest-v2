import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { dir, look, send } from "./helpers/journey";

// WF-04 (workflows PRD, section 13): publish a free course, put it in a community, a person enrols, resumes and finishes; unlinking keeps it.
// Synthetic records only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

for (const width of [390, 1440]) {
  test(`WF-04 creator: a free course from draft to finished, linked and unlinked, at ${width}px`, async ({ page, browser }) => {
    test.setTimeout(400_000);
    await mkdir(dir, { recursive: true });
    const size = { width, height: width === 390 ? 844 : 900 };
    await page.setViewportSize(size);
    await signIn(page, `journey-${randomUUID()}@example.invalid`);
    const tenant = (await send(page, "post", "/api/workspaces", { name: "Open Table Teaching", audience: "church" })).tenantId as string;
    const api = `/api/workspaces/${tenant}`, slug = `identity-${randomUUID().slice(0, 8)}`;
    const course = await send(page, "post", `${api}/catalog`, { kind: "course", slug, title: "Identity in Christ", summary: "Two short lessons.", visibility: "listed",
      lessons: [{ title: "Loved", body: body("You are loved."), published: true }, { title: "Sent", body: body("You are sent."), published: true },
        { title: "Still writing", body: body("Not for learners yet."), published: false }] });

    const learning = await browser.newContext({ baseURL: origin, viewport: size, reducedMotion: "reduce" });
    try {
      const learner = await learning.newPage();
      await signIn(learner);
      // A draft is nobody's but the ministry's.
      expect((await learner.request.get(`/api/catalog/${slug}`)).status()).toBe(404);
      const published = await send(page, "put", `${api}/catalog/${course.id}/state`, { version: course.version, state: "published" });
      const community = await send(page, "post", `${api}/communities`, { name: "Study circle", slug: `${slug}-circle` });
      await send(page, "put", `${api}/communities/${community.id}/catalog/${course.id}`, { position: 0 });

      // The learner enrols by their own press, finishes one lesson, comes back and finishes the other.
      await learner.goto(`/courses/${slug}`);
      expect((await learner.request.get(`/api/catalog/${slug}/content`)).status()).toBe(404);
      await learner.locator(width < 1024 ? "[data-course-footer]" : "[data-course-card]").getByRole("button", { name: "Start for free" }).click();
      await expect(learner).toHaveURL(new RegExp(`/courses/${slug}/learn`));
      const content = await send(learner, "get", `/api/catalog/${slug}/content`);
      expect(content.lessons.map((lesson: { title: string }) => lesson.title)).toEqual(["Loved", "Sent"]);
      await send(learner, "put", `/api/catalog/${slug}/lessons/${content.lessons[0].id}/progress`, { completed: true });
      await learner.goto("about:blank");
      await learner.goto(`/courses/${slug}`);
      await expect(learner.getByText(/^1 of 2 lessons/).filter({ visible: true }).first()).toBeVisible();
      await look(learner, "wf04-resume", width);
      await send(learner, "put", `/api/catalog/${slug}/lessons/${content.lessons[1].id}/progress`, { completed: true });
      await learner.goto(`/courses/${slug}`);
      await expect(learner.getByText(/^2 of 2 lessons/).filter({ visible: true }).first()).toBeVisible();

      // Unlinked from the community, the course and the learner's access stay.
      await send(page, "delete", `${api}/communities/${community.id}/catalog/${course.id}`);
      expect((await learner.request.get(`/api/catalog/${slug}/content`)).status()).toBe(200);
      expect((await send(page, "get", `${api}/catalog/${course.id}`)).state ?? "published").toBe("published");
      // Withdrawn from publication, the lessons close.
      await send(page, "put", `${api}/catalog/${course.id}/state`, { version: published.version, state: "draft" });
      expect((await learner.request.get(`/api/catalog/${slug}/content`)).status()).toBe(404);
    } finally { await learning.close(); }
    await page.goto(`/workspaces/${tenant}/products`);
    await expect(page.getByText("Identity in Christ").filter({ visible: true }).first()).toBeVisible();
    await look(page, "wf04-products", width);
  });
}
