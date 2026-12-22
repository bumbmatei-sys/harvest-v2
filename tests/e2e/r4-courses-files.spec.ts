import { expectToolScreen } from "./helpers/tool-rows";
import { createHash, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";
import { phoneListOrderProblems } from "./helpers/phone-list-order";
import { smallTouchTargets } from "./helpers/touch-targets";
import { settleForAxe } from "./helpers/settle";

// UI rework R4, Tools A: with data, Courses has its ••• on the search row (it was a stray button under it) and Files drops its "only ready files can be downloaded" helper line on the unified phone.
const expect = base.configure({ timeout: 30_000 });
// Screenshots go to R4_SHOTS (default audit-shots/, which CI uploads), never committed.
const dir = process.env.R4_SHOTS ?? "audit-shots";
async function shoot(page: Page, name: string) {
  await mkdir(dir, { recursive: true });
  for (const mode of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
}

test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the navigation reference pattern ships with the unified menu");
test("Courses ••• sits on the search row and Files has no helper line, with data", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`, stamp = randomUUID().slice(0, 8);
  const lesson = { title: "Welcome", published: true, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "You are here." }] }] } };
  const created = await (await page.request.post(`${api}/catalog`, { headers: { origin }, data: { kind: "course", slug: `romans-${stamp}`, title: "Romans together", summary: "Eight weeks together.", visibility: "listed", lessons: [lesson] } })).json() as { id: string; version: number };
  expect((await page.request.put(`${api}/catalog/${created.id}/state`, { headers: { origin }, data: { version: created.version, state: "published" } })).ok()).toBe(true);
  const bytes = Buffer.from("Prayer guide\n".repeat(50));
  const upload = await (await page.request.post(`${api}/files`, { headers: { origin }, data: { name: "prayer-guide.txt", mime: "text/plain", size: bytes.length, checksum: createHash("sha256").update(bytes).digest("hex"), visibility: "private" } })).json();
  expect((await page.request.put(upload.upload.url, { headers: upload.upload.headers, data: bytes })).ok()).toBe(true);
  expect((await page.request.post(`${api}/files/${upload.file.id}/confirm`, { headers: { origin } })).status()).toBe(200);

  await page.goto(`/workspaces/${tenant}/courses`);
  await expect(page.locator("main").getByText("Romans together").first()).toBeVisible();
  expect(await phoneListOrderProblems(page, { chips: false }), "courses header order").toEqual([]);
  await expect(page.locator("main [data-phone-more]")).toBeVisible();
  expect(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true })).toEqual([]);

  await expect(page.locator("main [data-tool-rows]")).toContainText("Free course");
  await shoot(page, "courses");
  await expectToolScreen(page, "Courses");

  await page.goto(`/workspaces/${tenant}/files`);
  await expect(page.locator("main").getByText("prayer-guide.txt").first()).toBeVisible();
  await expect(page.locator("main").getByText("Only ready files can be downloaded.")).toHaveCount(0);
  await expect(page.locator('main [data-tool-rows] [data-file-row="file"]')).toHaveCount(1);
  expect(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true })).toEqual([]);
  await shoot(page, "files");
  await expectToolScreen(page, "Files");
});
