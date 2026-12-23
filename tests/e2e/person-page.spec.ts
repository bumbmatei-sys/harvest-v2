import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect as check, test } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { blankMinisterProfile } from "../../src/lib/minister-profile";

// U05: a person's own page at /@handle, off until they switch it on and confirm. Synthetic data only.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";

test("a person puts their profile on the web, a signed-out visitor reads it, and switching it off closes it", async ({ page, browser }) => {
  await signIn(page, `pp-${randomUUID()}@example.invalid`);
  const body = { ...blankMinisterProfile("Sample Teacher"), visibility: "public" as const, adult: true, roles: ["teacher" as const], about: "Synthetic about text." };
  const saved = await page.request.put("/api/account/minister-profile", { headers: { origin }, data: body });
  expect(saved.ok(), await saved.text()).toBe(true);
  const handle = `sample-${randomUUID().slice(0, 8)}`;
  const visitorContext = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 } });
  const visitor = await visitorContext.newPage();

  await page.goto("/account/minister");
  const section = page.locator("[data-public-web-page]"), toggle = section.getByRole("switch", { name: "Show on the web" });
  await expect(toggle).not.toBeChecked();
  await section.getByRole("textbox", { name: "Address" }).fill(handle);
  await section.getByRole("button", { name: "Save address" }).click();
  await expect(toggle).toBeEnabled();
  // A saved address alone opens nothing.
  expect((await visitor.goto(`/@${handle}`))!.status()).toBe(404);

  await toggle.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Turn on" }).click();
  await expect(toggle).toBeChecked();
  await expect(section.getByRole("button", { name: "Copy link" })).toBeVisible();

  expect((await visitor.goto(`/@${handle}`))!.status()).toBe(200);
  await expect(visitor.locator("[data-person-page]")).toContainText("Synthetic about text.");
  await expect(visitor.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await settleForAxe(visitor);
  expect((await new AxeBuilder({ page: visitor }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  mkdirSync(shots, { recursive: true });
  await visitor.screenshot({ path: `${shots}/person-page-390.png`, animations: "disabled", fullPage: true });
  await page.screenshot({ path: `${shots}/person-web-switch-390.png`, animations: "disabled", fullPage: true });

  await toggle.click();
  await expect(toggle).not.toBeChecked();
  expect((await visitor.goto(`/@${handle}`))!.status()).toBe(404);
  await visitorContext.close();
});
