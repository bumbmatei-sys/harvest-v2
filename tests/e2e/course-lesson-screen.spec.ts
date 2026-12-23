import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The lesson screens on a phone: a video lesson shows its link and the video at once; a text lesson has the Docs writing tools. Pictures, never committed.
test("phone: video lesson and text lesson screens", async ({ page }) => {
  test.setTimeout(600_000);
  // The provider's frame is answered by the test: nothing leaves the machine.
  await page.context().route(/youtube(-nocookie)?\.com/, (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Video</title><body style='margin:0;height:100vh;display:grid;place-items:center;background:#222;color:#fff;font:16px system-ui'>Video preview</body>" }));
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `lesson-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const created = await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "course", title: "Bible basics", slug: `basics-${randomUUID().slice(0, 8)}`, summary: "", visibility: "hidden", labels: { level: null, section: null, lesson: null }, sections: [] } });
  expect(created.ok(), await created.text()).toBe(true);
  const id = (await created.json()).id as string;
  await page.goto(`/workspaces/${tenant}/products/${id}`);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Add video lesson" }).click();
  const shot = async (name: string) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, scheme);
      await page.screenshot({ path: `audit-shots/lesson/${name}-390-${scheme}.png`, animations: "disabled" });
    }
  };
  const sheet = page.locator("[data-lesson-sheet]");
  await page.locator("[data-lesson-row]").first().click();
  await sheet.getByLabel("Title of lesson 1").fill("Why we gather");
  await sheet.getByLabel("Video link").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await expect(sheet.locator("[data-lesson-video-frame]")).toBeVisible();
  await shot("video");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Add text lesson" }).click();
  await page.locator("[data-lesson-row]").nth(1).click();
  await sheet.getByLabel("Title of lesson 2").fill("Reading together");
  const text = sheet.getByRole("textbox", { name: "Content of lesson 2" });
  await text.click();
  await page.keyboard.type("Open the passage and read it aloud.");
  await expect(sheet.getByRole("button", { name: "Add a video" })).toBeVisible();
  await shot("text");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Next" }).click();
  await page.locator("[data-lesson-row]").nth(1).click();
  await expect(sheet.getByRole("textbox", { name: "Content of lesson 2" })).toContainText("Open the passage and read it aloud.");
});
