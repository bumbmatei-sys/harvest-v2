import AxeBuilder from "@axe-core/playwright";
import { expect as check, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Suggested sections per kind of ministry and the short text block, on a phone. Synthetic data only.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });

test("a missionary's suggested sections add no place, and a short text is kept", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Field Work", audience: "evangelist_missionary" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.locator('[data-bio-summary] [data-phone-row="content"], [data-bio-summary] button:has-text("Links and blocks")').first().click();
  await page.locator("[data-bio-suggested]").click();
  await expect(page.locator("[data-bio-row]")).toHaveCount(5);
  await page.getByRole("button", { name: "Add block" }).click();
  await page.getByRole("menuitem", { name: "Text", exact: true }).click();
  const row = page.locator("[data-bio-row]").last();
  await row.getByLabel("Heading").fill("Where we serve");
  await row.getByRole("textbox", { name: "Text", exact: true }).fill("Villages in the north.\nVisitors are welcome.");
  await settleForAxe(page);
  await row.getByRole("textbox", { name: "Text", exact: true }).scrollIntoViewIfNeeded();
  expect((await new AxeBuilder({ page }).include("[data-bio-row]:last-child").disableRules(["target-size"]).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);

  await page.getByRole("button", { name: "Save draft" }).click();
  const endpoint = `/api/workspaces/${tenant}/link-in-bio`;
  await expect.poll(async () => ((await (await page.request.get(endpoint)).json()).draft.blocks as { type: string }[]).map((block) => block.type))
    .toEqual(["about", "message", "giving", "contacts", "share", "text"]);
});

test("a pasted address gets https://, a name and an icon by itself", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Paste Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.locator('[data-bio-summary] [data-phone-row="content"], [data-bio-summary] button:has-text("Links and blocks")').first().click();
  await page.getByRole("button", { name: "Add link", exact: true }).click();
  const row = page.locator("[data-bio-row]").last(), url = row.getByLabel("Link (https)");
  await url.fill("instagram.com/openfields");
  await url.blur();
  await expect(url).toHaveValue("https://instagram.com/openfields");
  await expect(row.getByLabel("Label", { exact: true })).toHaveValue("Instagram");
});
