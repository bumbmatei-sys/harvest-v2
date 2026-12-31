import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A course on a phone in the shared builder: the course screen, a video lesson and a text lesson as full screens. Pictures, never committed.
test("phone: course, video lesson and text lesson", async ({ page }) => {
  test.setTimeout(600_000);
  // The provider's frame is answered by the test: nothing leaves the machine.
  await page.context().route(/youtube(-nocookie)?\.com/, (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Video</title><body style='margin:0;height:100vh;display:grid;place-items:center;background:#222;color:#fff;font:16px system-ui'>Video preview</body>" }));
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `lesson-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const created = await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "course", title: "Foundations of faith", slug: `basics-${randomUUID().slice(0, 8)}`, summary: "Four short lessons for anyone new to church.", visibility: "listed", labels: { level: null, section: null, lesson: null }, sections: [] } });
  expect(created.ok(), await created.text()).toBe(true);
  const id = (await created.json()).id as string;
  await page.goto(`/workspaces/${tenant}/products/${id}`);
  const screen = page.locator("[data-builder-screen]");
  await expect(screen).toBeVisible();
  const shot = async (name: string) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, scheme);
      await page.screenshot({ path: `audit-shots/course/${name}-390-${scheme}.png`, animations: "disabled" });
    }
  };
  const cover = await sharp({ create: { width: 1200, height: 675, channels: 3, background: "#6c8a7b" } }).jpeg().toBuffer();
  await screen.locator('[data-builder-header] input[type="file"]').setInputFiles({ name: "cover.jpg", mimeType: "image/jpeg", buffer: cover });
  // The crop step opens once the file's bytes have been read, so it is waited for (isVisible does not wait), and the cover is stored before going on.
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect(screen.locator("[data-builder-header] [data-image-slot]")).toHaveAttribute("data-filled", "true", { timeout: 60_000 });

  const lesson = page.locator("[data-lesson-screen]");
  const addLesson = async (tile: string) => { await page.locator("[data-builder-add]").click(); await page.locator(`[data-builder-tile="${tile}"]`).click(); await expect(lesson).toBeVisible(); };
  await addLesson("video");
  await expect(lesson.getByRole("textbox", { name: "Write the lesson" })).toBeVisible();
  await shot("new-video");
  await lesson.getByLabel("Lesson title").fill("Why we gather");
  await lesson.getByRole("button", { name: "Paste a link" }).click();
  await lesson.getByLabel("Video link").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await expect(lesson.locator("[data-lesson-video-frame]")).toBeVisible();
  const writing = lesson.getByRole("textbox", { name: "Write the lesson" });
  await writing.click();
  await page.keyboard.type("Church is not a building. It is people who need each other.");
  await lesson.getByRole("switch", { name: "Visible to learners" }).click();
  // The first save compiles the route on the dev server (several seconds there; about 0.1 s after).
  await expect(lesson.getByRole("status")).toHaveText("Saved", { timeout: 60_000 });
  await shot("video");
  // The length is optional and shown only once filled.
  await lesson.getByRole("button", { name: "Lesson actions" }).click();
  await page.getByRole("menuitem", { name: "Length" }).click();
  await page.getByLabel("Minutes").fill("8");
  await page.keyboard.press("Escape");
  await expect(lesson.locator("[data-lesson-length]")).toHaveText("8 min");
  await expect(lesson.getByRole("status")).toHaveText("Saved", { timeout: 60_000 });
  // The device's Back after adding from the drawer returns to the course in one step.
  await page.goBack();
  await expect(lesson).toHaveCount(0);
  await expect(screen.locator("[data-builder-block]")).toHaveCount(1);

  await addLesson("text");
  await lesson.getByLabel("Lesson title").fill("Reading together");
  await writing.click();
  await page.keyboard.type("Open the passage and read it aloud. Let one person read, and everyone else listen.");
  await shot("text");
  // The first save compiles the route on the dev server (several seconds there; about 0.1 s after).
  await expect(lesson.getByRole("status")).toHaveText("Saved", { timeout: 60_000 });
  await lesson.getByRole("button", { name: "Back" }).click();
  await expect(screen.locator("[data-builder-block]")).toHaveCount(2);
  await expect.poll(() => screen.locator('[data-image-slot="cover"] img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  // Drawn, not only touchable: the docked button is 50px high and filled.
  expect(await screen.locator("[data-builder-publish]").evaluate((el) => [el.getBoundingClientRect().height, getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)"])).toEqual([50, true]);
  // What is typed is what is in the field: a suggested text never joins it.
  await screen.locator("[data-builder-open]").nth(1).click();
  await lesson.getByLabel("Lesson title").fill("");
  await lesson.getByLabel("Lesson title").pressSequentially("Reading together");
  await expect(lesson.getByLabel("Lesson title")).toHaveValue("Reading together");
  await expect(lesson.getByRole("textbox", { name: "Write the lesson" })).toHaveText("Open the passage and read it aloud. Let one person read, and everyone else listen.");
  // The device's Back closes the lesson, not the course.
  await page.goBack();
  await expect(screen.locator("[data-builder-block]")).toHaveCount(2);
  await expect(lesson).toHaveCount(0);
  await shot("course");

  await page.reload();
  await expect(screen.locator("[data-builder-block]")).toHaveCount(2);
  await expect(screen.locator("[data-builder-block]").first()).toContainText("8 min");
  await screen.locator("[data-builder-open]").nth(1).click();
  await expect(lesson.getByRole("textbox", { name: "Write the lesson" })).toContainText("Open the passage and read it aloud.");
});
