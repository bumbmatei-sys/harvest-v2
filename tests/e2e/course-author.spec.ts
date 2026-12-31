import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import sharp from "sharp";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./helpers/test";
import { settleForAxe } from "./helpers/settle";
import { origin, signIn } from "./helpers/session";

const axeTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
// A person chooses to be shown, the course shows them, and their page lists their courses. Pictures, never committed.
const shots = process.env.AUTHOR_SHOTS ?? "audit-shots/author";
test("a course's author: own switch, byline, author page", async ({ browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" }), page = await context.newPage();
  await signIn(page, `author-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Anna Meyer", locale: null, cityRegion: null } })).status()).toBe(200);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `author-${randomUUID().slice(0, 8)}`;
  const made = await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "course", slug, title: "Foundations of faith", summary: "Four short lessons for anyone new to church.", visibility: "listed",
    lessons: [{ title: "Why we gather", body: { type: "doc", content: [{ type: "paragraph" }] }, published: true }] } })).json() as { id: string; version: number };
  // A picture that reads like a photo in the pictures, not one flat colour.
  const cover = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="600"><defs><linearGradient id="s" x2="0" y2="1"><stop offset="0" stop-color="#31507a"/><stop offset="1" stop-color="#e0a070"/></linearGradient></defs><rect width="1200" height="600" fill="url(#s)"/><circle cx="820" cy="300" r="90" fill="#ffe2a8"/><path d="M0 420 L260 250 L470 400 L700 270 L1200 470 V600 H0Z" fill="#33454f"/><path d="M0 500 Q300 420 640 500 T1200 480 V600 H0Z" fill="#1f2f2c"/></svg>')).jpeg().toBuffer();
  const shot = async (name: string, sizes: readonly (readonly [number, number])[] = [[390, 844], [1440, 900]]) => {
    for (const [width, height] of sizes) for (const scheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: scheme });
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, scheme);
      await settleForAxe(page);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, animations: "disabled" });
    }
    await page.setViewportSize({ width: 390, height: 844 });
  };
  await page.goto(`/workspaces/${tenant}/products/${made.id}`);
  const screen = page.locator("[data-builder-screen]");
  await expect(screen.locator("[data-builder-author]")).toContainText("Grace Community Church");
  await screen.locator('[data-builder-header] input[type="file"]').setInputFiles({ name: "cover.jpg", mimeType: "image/jpeg", buffer: cover });
  const use = page.getByRole("button", { name: "Use picture" });
  // The crop step opens once the file's bytes have been read, so it is waited for (isVisible does not wait), and the cover is stored before the page is reloaded.
  await use.click();
  await expect(screen.locator("[data-builder-header] [data-image-slot]")).toHaveAttribute("data-filled", "true", { timeout: 60_000 });
  // A failed load says so and offers another try; no name is guessed meanwhile.
  await page.route("**/author", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
  await page.reload();
  // The author is read after the page loads; a cold server takes longer than the default wait.
  await expect(screen.locator("[data-builder-author]")).toContainText("Couldn't load the author", { timeout: 30_000 });
  await screen.locator("[data-builder-author]").click();
  await page.unroute("**/author");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("[data-author-panel]")).toBeVisible();
  await page.goBack();
  await screen.locator("[data-builder-author]").click();
  const panel = page.locator("[data-author-panel]");
  await panel.getByRole("switch", { name: "Show me as an author" }).click();
  await panel.getByLabel("Your line (optional)").fill("Pastor");
  await panel.getByRole("button", { name: /Pastor/ }).click();
  await expect(panel.getByRole("button", { name: /Pastor/ })).toHaveAttribute("aria-pressed", "true");
  expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations).toEqual([]);
  // Phone size only: a wider window shows the computer editor and leaves this screen.
  await shot("choose", [[390, 844]]);
  // Typing and switching off at once: the waiting save of the line never switches the person back on.
  const answers: string[] = [], onAnswer = (response: import("@playwright/test").Response) => { if (response.url().endsWith("/author") && response.request().method() === "PUT") answers.push(response.request().postData() ?? ""); };
  page.on("response", onAnswer);
  const line = panel.getByLabel("Your line (optional)"), showMe = panel.getByRole("switch", { name: "Show me as an author" });
  await line.pressSequentially(" too");
  await showMe.evaluate((node: HTMLElement) => node.click());
  await expect(showMe).not.toBeChecked();
  await page.waitForTimeout(1_200);
  await expect(showMe).not.toBeChecked();
  expect(answers.at(-1)).toContain('"shown":false');
  page.off("response", onAnswer);
  await showMe.click();
  await line.fill("Pastor");
  await panel.getByRole("button", { name: /Pastor/ }).click();
  await expect(panel.getByRole("button", { name: /Pastor/ })).toHaveAttribute("aria-pressed", "true");
  await page.goBack();
  await expect(screen.locator("[data-builder-author]")).toContainText("Pastor");
  await shot("builder");
  // The computer editor's preview names the chosen author, also after a reload.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();
  await expect(page.locator("[data-preview-by]").first()).toHaveText("Course by Anna Meyer");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  const read = await (await page.request.get(`/api/workspaces/${tenant}/catalog/${made.id}`)).json() as { version: number };
  expect((await page.request.put(`/api/workspaces/${tenant}/catalog/${made.id}/state`, { headers: { origin }, data: { version: read.version, state: "published" } })).status()).toBe(200);
  await page.goto(`/courses/${slug}`);
  await expect(page.locator("[data-course-teacher]")).toContainText("Pastor");
  await shot("course-page");
  await page.locator("[data-course-teacher]").click();
  await expect(page).toHaveURL(new RegExp(`/courses/${slug}/author$`));
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Anna Meyer");
  await expect(page.getByRole("link", { name: /Foundations of faith/ }).first()).toBeVisible();
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations).toEqual([]);
  await shot("author-page");
  // The yes can be taken back from the person's own profile.
  await page.goto("/account/profile");
  await page.locator("[data-shown-as-author]").getByRole("button", { name: "Stop showing me in Grace Community Church" }).click();
  await expect(page.locator("[data-shown-as-author]")).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/workspaces/${tenant}/products/${made.id}`);
  await expect(page.locator("[data-preview-by]").first()).toHaveText("Course by Grace Community Church");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/courses/${slug}`);
  await expect(page.locator("[data-course-page]")).toBeVisible();
  await expect(page.locator("[data-course-teacher]")).toHaveCount(0);
  await context.close();
});
