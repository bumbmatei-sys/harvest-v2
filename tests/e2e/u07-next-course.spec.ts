import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// U07-04: finishing a course offers the next one, as a link. Synthetic records only; nobody is enrolled in the second course.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.U07_SHOTS ?? "audit-shots";

for (const [width, scheme] of [[390, "light"], [1440, "dark"]] as const) {
  test(`a finished course offers the next one at ${width}px`, async ({ page, browser }) => {
    test.setTimeout(300_000);
    await mkdir(dir, { recursive: true });
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await signIn(page);
    const headers = { origin };
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    const course = async (title: string) => {
      const slug = `course-${randomUUID().slice(0, 8)}`;
      const made = await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers, data: { kind: "course", title, slug, summary: "One short lesson.", visibility: "listed",
        lessons: [{ title: "Lesson one", body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Read and pray." }] }] }, published: true }] } })).json() as { id: string; version: number };
      const published = await page.request.put(`/api/workspaces/${tenant}/catalog/${made.id}/state`, { headers, data: { version: made.version, state: "published" } });
      expect(published.ok(), await published.text()).toBe(true);
      return { id: made.id, slug };
    };
    const first = await course("Foundations"), second = await course("Growing deeper");
    await page.goto(`/workspaces/${tenant}/products/${first.id}`);
    const card = page.locator("[data-next-course]").filter({ visible: true });
    // On a phone the setting is one row of the builder.
    if (width === 390) await page.getByRole("button", { name: /^Next course/ }).click({ timeout: 90_000 });
    await expect(card).toBeVisible({ timeout: 90_000 });
    if (width === 390) {
      await card.getByRole("radio", { name: "Growing deeper" }).click();
      await expect(card.getByRole("radio", { name: "Growing deeper" })).toBeChecked();
      await expect(card.getByRole("radio", { name: "Growing deeper" })).toBeEnabled();
    } else {
      await card.getByRole("combobox").selectOption({ label: "Growing deeper" });
      await expect(card.getByRole("combobox")).toBeEnabled();
    }
    await settleForAxe(page);
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${dir}/u07-next-course-editor-${width}-${scheme}.png` });

    const context = await browser.newContext({ baseURL: origin, viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: "reduce" });
    const learner = await context.newPage();
    await learner.emulateMedia({ colorScheme: scheme });
    await signIn(learner);
    expect((await learner.request.post("/api/account/onboarding", { headers, data: { action: "skip" } })).ok()).toBe(true);
    expect((await learner.request.post(`/api/catalog/${first.slug}/enrolment`, { headers })).ok()).toBe(true);
    await learner.goto(`/courses/${first.slug}`);
    await expect(learner.locator("[data-next-course-offer]")).toHaveCount(0);
    const content = await (await learner.request.get(`/api/catalog/${first.slug}/content`)).json() as { lessons: { id: string }[] };
    expect((await learner.request.put(`/api/catalog/${first.slug}/lessons/${content.lessons[0].id}/progress`, { headers, data: { completed: true } })).ok()).toBe(true);
    await learner.reload();
    const offer = learner.locator("[data-next-course-offer]").filter({ visible: true });
    await expect(offer).toContainText("Growing deeper");
    await settleForAxe(learner);
    expect(await learner.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await learner.screenshot({ path: `${dir}/u07-next-course-offer-${width}-${scheme}.png` });
    await offer.click();
    await learner.waitForURL(new RegExp(`/courses/${second.slug}$`));
    await context.close();
  });
}
