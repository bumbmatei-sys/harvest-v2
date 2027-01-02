import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";

// The profile of a person who has no name yet: no warning before they touch the field, and the page ends where its content ends.
test.use({ actionTimeout: 60_000, reducedMotion: "reduce", viewport: { width: 360, height: 700 } });

test("a profile without a name warns only after the field is used, and does not scroll past its end", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `noname-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try { await admin.query("update users set name = '' where email = $1", [email]); } finally { await admin.end(); }
  await page.goto("/account/profile");
  const name = page.locator("#account-name"), warning = page.locator("#account-name-missing");
  await expect(name).toBeEnabled({ timeout: 120_000 });
  for (const width of [360, 390, 430]) for (const colorScheme of ["light", "dark"] as const) {
    await page.setViewportSize({ width, height: 700 });
    await page.emulateMedia({ colorScheme });
    await page.evaluate((mode) => { localStorage.setItem("harvest-color-mode", mode); document.documentElement.dataset.theme = mode; document.documentElement.classList.toggle("dark", mode === "dark"); }, colorScheme);
    await page.screenshot({ path: `${process.env.B5_SHOTS ?? "audit-shots"}/profile-top-${width}-${colorScheme}.png`, animations: "disabled" });
    await page.evaluate(() => { for (const element of [document.scrollingElement!, ...document.querySelectorAll("main, [data-shell-content]")]) element.scrollTop = element.scrollHeight; });
    await page.screenshot({ path: `${process.env.B5_SHOTS ?? "audit-shots"}/profile-end-${width}-${colorScheme}.png`, animations: "disabled" });
    const scrolled = await page.evaluate(() => Math.max(...[document.scrollingElement!, ...document.querySelectorAll("main, [data-shell-content]")].map((element) => element.scrollTop)));
    await expect.soft(warning, `${width}: no warning before the field is used`).toHaveCount(0);
    expect.soft(scrolled, `${width}: nothing to scroll`).toBe(0);
  }
  await name.fill("Ruth");
  await name.fill("");
  await expect(warning).toBeVisible();
});
