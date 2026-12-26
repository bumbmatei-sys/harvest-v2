import { randomUUID } from "node:crypto";
import { expect as playwrightExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { closePart, openPart } from "./helpers/community-editor";

// Shell slice S8: `?step=<id>` opens that step of the shared EditorShell (community editor, campaign wizard), falls back for unknown or
// locked steps, and the address follows every step change without adding history entries.
const expect = playwrightExpect.configure({ timeout: 15_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const search = (page: Page) => new URL(page.url()).search;

async function community(page: Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const created = await page.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "Grace Bible Study", slug: `grace-${randomUUID().slice(0, 8)}` } });
  expect(created.status()).toBe(201);
  return { tenant, url: `/workspaces/${tenant}/communities/${(await created.json()).id}/edit` };
}

test("community editor: ?step= opens that part's drawer, falls back safely and follows what is opened", async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  const { url } = await community(page);
  const drawer = (part: string) => page.locator(`[data-editor-drawer=${part}]`);

  // Without the parameter the screen opens with no drawer and the address stays plain.
  await page.goto(url);
  await expect(page.locator("[data-community-editor]")).toBeVisible();
  await expect(page.locator("[data-editor-drawer]")).toHaveCount(0);
  expect(search(page)).toBe("");

  // A known part opens; the older step names still work.
  await page.goto(`${url}?step=join`);
  await expect(drawer("join")).toBeVisible();
  await page.goto(`${url}?step=joining`);
  await expect(drawer("join")).toBeVisible();
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations).toEqual([]);

  // Opening another part replaces the parameter. The only history entry is the drawer's own, so Back closes it and stays in the editor.
  await closePart(page);
  await openPart(page, "channels");
  await expect(page).toHaveURL(/\?step=channels$/);
  await page.goBack();
  await expect(page.locator("[data-editor-drawer]")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${url}$`));
  await openPart(page, "channels");
  await expect(page).toHaveURL(/\?step=channels$/);
  await page.reload();
  await expect(drawer("channels")).toBeVisible();
  await closePart(page);
  expect(search(page)).toBe("");

  // An unknown value opens nothing and is dropped; other parameters stay.
  for (const value of ["messages", "nope", "JOINING"]) {
    await page.goto(`${url}?step=${value}&from=test`);
    await expect(page).toHaveURL(/\?from=test$/);
    await expect(page.locator("[data-editor-drawer]")).toHaveCount(0);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${url}?step=people`);
  await expect(drawer("members")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("new project: ?step= opens that part's drawer of a draft, drops an unknown value and follows what is opened", async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}/campaigns`;
  const draft = await (await page.request.post(`/api${root}/drafts`, { headers: { origin, "Idempotency-Key": `step-link-${randomUUID()}` }, data: { type: "local_outreach" } })).json();
  const drawer = (part: string) => page.locator(`[data-project-drawer="${part}"]`);

  await page.goto(`${root}/drafts/${draft.id}?step=leaders`);
  await expect(drawer("leaders")).toBeVisible();
  await drawer("leaders").locator("[data-project-done]").click();
  await expect(page.locator("[data-project-drawer]")).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/drafts/${draft.id}$`));
  await page.locator('[data-project-row="place"]').click();
  await expect(page).toHaveURL(/\?step=place$/);
  await page.reload();
  await expect(drawer("place")).toBeVisible();

  await page.goto(`${root}/drafts/${draft.id}?step=unknown`);
  await expect(page).toHaveURL(new RegExp(`/drafts/${draft.id}$`));
  await expect(page.locator("[data-project-drawer]")).toHaveCount(0);
  expect(errors).toEqual([]);
});
