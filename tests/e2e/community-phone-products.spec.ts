import { mkdir } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Community phone screens from the founder's mockup, stage 2: the Products tab (search, type chips, rows), the product sheets (access step,
// curriculum or files) and the host's Manage sheet, at 390px in light and dark. Courses and downloads only. Synthetic data only; screenshots go to CP_SHOTS.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const dir = process.env.CP_SHOTS ?? "test-results/cp-shots";
const headers = { origin };
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

async function person(page: Page, name: string) {
  await signIn(page, `cpp-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
}
async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    expect.soft(await smallTouchTargets(page, { heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png`, fullPage: true });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

test("community phone screens, stage 2: Products, product sheets and Manage", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await person(page, "Paul Grant");
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `cpp-${randomUUID().slice(0, 8)}`, api = `/api/workspaces/${tenant}`;
  const course = await (await page.request.post(`${api}/catalog`, { headers, data: { kind: "course", slug: `foundations-${slug}`, title: "Foundations of faith", summary: "Build a steady foundation.", visibility: "listed",
    lessons: ["A foundation of faith", "Building a rhythm of prayer"].map((title) => ({ title, published: true, body: doc("Read together.") })) } })).json();
  expect((await page.request.put(`${api}/catalog/${course.id}/state`, { headers, data: { version: course.version, state: "published" } })).status()).toBe(200);
  const bytes = Buffer.from("Bible study guide\n".repeat(20));
  const created = await (await page.request.post(`${api}/files`, { headers, data: { name: "guide.txt", mime: "text/plain", size: bytes.length, checksum: createHash("sha256").update(bytes).digest("hex"), visibility: "private" } })).json();
  expect((await page.request.put(created.upload.url, { headers: created.upload.headers, data: bytes })).ok()).toBe(true);
  expect((await page.request.post(`${api}/files/${created.file.id}/confirm`, { headers })).status()).toBe(200);
  const guide = await (await page.request.post(`${api}/catalog`, { headers, data: { kind: "download", slug: `guide-${slug}`, title: "Bible study guide", summary: "A practical study companion.", visibility: "listed", fileIds: [created.file.id] } })).json();
  expect((await page.request.put(`${api}/catalog/${guide.id}/state`, { headers, data: { version: guide.version, state: "published" } })).status()).toBe(200);
  const community = await (await page.request.post(`${api}/communities`, { headers, data: { name: "Harvest Community", slug } })).json();
  const settings = await (await page.request.patch(`${api}/communities/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`${api}/communities/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  expect((await page.request.put(`${api}/communities/${community.id}/catalog/${course.id}`, { headers, data: { position: 0 } })).ok()).toBe(true);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  try {
    const member = await context.newPage();
    member.on("pageerror", (error) => errors.push(error.message));
    await person(member, "Ruth Lane");
    expect((await member.request.post(`/api/communities/${slug}/join`, { headers, data: { rulesVersion: 0, adult: true } })).ok()).toBe(true);

    // The member sees one product; no Manage, no Attach. Search and type chips filter; the row opens the product sheet with the access step.
    await member.goto(`/communities/${slug}/products`);
    const screen = member.locator("[data-community-products]");
    await expect(screen.getByRole("heading", { level: 1, name: "Products" })).toBeVisible();
    // No line under the heading (as drawn).
    await expect(screen.getByText("Learn and grow with Harvest Community.")).toHaveCount(0);
    await expect(screen.getByRole("button", { name: "Manage" })).toHaveCount(0);
    await expect(screen.getByRole("button", { name: "Foundations of faith" })).toContainText("Included");
    await expect(screen.getByRole("button", { name: "Bible study guide" })).toHaveCount(0);
    await screen.getByRole("button", { name: "Resources" }).click();
    await expect(screen.getByText("No matching products")).toBeVisible();
    await screen.getByRole("button", { name: "All" }).click();
    await screen.getByRole("searchbox", { name: "Search products" }).fill("zzz");
    await expect(screen.getByText("No matching products")).toBeVisible();
    await screen.getByRole("searchbox", { name: "Search products" }).fill("found");
    await audit(member, "products");
    await screen.getByRole("button", { name: "Foundations of faith" }).click();
    const sheet = member.getByRole("dialog", { name: "Course" });
    await expect(sheet.getByRole("heading", { name: "Foundations of faith" })).toBeVisible();
    await audit(member, "product-sheet");
    await sheet.getByRole("button", { name: "Start course" }).click();
    await member.waitForURL(`**/courses/foundations-${slug}/learn`);
    await member.goto(`/communities/${slug}/products`);
    await member.getByRole("button", { name: "Foundations of faith" }).click();
    const enrolled = member.getByRole("dialog", { name: "Course" });
    await expect(enrolled.getByRole("link", { name: "Start course" })).toBeVisible();
    await expect(enrolled.getByText("Course curriculum")).toBeVisible();
    await expect(enrolled.getByText("A foundation of faith")).toBeVisible();
    await audit(member, "product-sheet-enrolled");
    await member.keyboard.press("Escape");

    // The host attaches the download from the Manage sheet.
    await page.goto(`/communities/${slug}/products`);
    const host = page.locator("[data-community-products]");
    await expect(host.getByRole("button", { name: "Manage" })).toBeVisible();
    await host.getByRole("button", { name: "Attach products" }).click();
    const manage = page.getByRole("dialog", { name: "Manage products" });
    await expect(manage.getByRole("switch", { name: "Foundations of faith" })).toHaveAttribute("aria-checked", "true");
    const toggle = manage.getByRole("switch", { name: "Bible study guide" });
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();
    await audit(page, "manage-sheet");
    await manage.getByRole("button", { name: /^Save changes/ }).click();
    await expect(host.getByRole("button", { name: "Bible study guide" })).toBeVisible();
    await member.reload();
    await member.getByRole("button", { name: "Bible study guide" }).click();
    const download = member.getByRole("dialog", { name: "Resource" });
    await expect(download.getByRole("button", { name: "Get it" })).toBeVisible();
    await download.getByRole("button", { name: "Get it" }).click();
    await expect(member.getByRole("dialog", { name: "Resource" }).getByRole("button", { name: "Open guide.txt" })).toBeVisible();
    await expect(member.getByRole("dialog", { name: "Resource" }).getByRole("button", { name: "Save guide.txt offline" }).or(member.getByRole("dialog", { name: "Resource" }).locator("[data-save-offline]"))).toBeVisible();
    await expect(member.getByRole("dialog", { name: "Resource" }).getByText(/download/i)).toHaveCount(0);
    await audit(member, "product-sheet-files");
  } finally { await context.close(); }
  expect(errors).toEqual([]);
});
