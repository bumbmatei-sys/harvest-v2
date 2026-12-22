import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// U06 step 4: a person's opt-in minister profile. Screenshots at 390 and 1440 px go to audit-shots/.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.HARVEST_SHOTS_SCALE ?? 1) });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";

const saved = async (page: Page) => (await (await page.request.get("/api/account/minister-profile")).json()).profile;
async function audit(page: Page, name: string, scheme: string) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} horizontal scroll`).toBe(true);
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: `${shots}/${name}-${page.viewportSize()!.width}-${scheme}.png`, fullPage: name === "minister-form", animations: "disabled", scale: "device" });
}

for (const scheme of ["light", "dark"] as const) {
  test(`a person lists, previews, pauses and removes a minister profile, ${scheme}`, async ({ page }) => {
    // A fresh dev server compiles sign-in and both pages on the first run: 22 s measured locally, too close to the 30 s default for a cold runner.
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme: scheme });
    const problems: string[] = [];
    page.on("console", (message) => { if (message.type() === "error" && !message.text().startsWith("Failed to load resource") && !message.text().startsWith("Encountered a script tag")) problems.push(message.text().slice(0, 600)); });
    page.on("pageerror", (error) => problems.push(error.message));
    await signIn(page);
    await page.goto("/account/profile");
    await page.getByRole("link", { name: "Minister profile" }).click();
    const form = page.locator("[data-minister-form]");
    await expect(form.getByRole("radio", { name: "Not listed" })).toBeChecked();
    await expect(form.getByRole("button", { name: "Save" })).toBeEnabled();

    // Pausing means nothing while the profile is not listed.
    await expect(form.getByRole("switch", { name: "Paused" })).toHaveCount(0);
    await form.getByRole("radio", { name: "Churches only" }).check();
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByRole("alert")).toHaveText("Only adults can be listed");
    await form.getByRole("checkbox", { name: "I am 18 or older" }).check();
    await form.getByLabel("Display name").fill("Synthetic Teacher");
    await form.getByRole("button", { name: "Teacher" }).click();
    await form.getByLabel("Skills").fill("Youth work, Teaching");
    await form.getByLabel("Languages").selectOption("ro");
    await form.getByLabel("Country").selectOption("RO");
    await form.getByLabel("Denomination").selectOption("Baptist");
    await form.getByLabel("About").fill("Write to me@example.invalid");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form.getByRole("alert")).toHaveText("Leave out email addresses, phone numbers and links");
    await form.getByLabel("About").fill("I teach and help with young people.");
    await form.getByRole("button", { name: "Save" }).click();
    await expect.poll(async () => (await saved(page))?.visibility).toBe("churches");
    await audit(page, "minister-form", scheme);

    // Saved is said beside the buttons, which stay on screen; the age question, once saved, is not asked again.
    const actions = form.locator("[data-minister-actions]");
    await expect(actions.getByRole("status")).toHaveText("Profile saved");
    await expect(actions.getByRole("button", { name: "Save" })).toBeInViewport();
    await expect(form.getByRole("checkbox", { name: "I am 18 or older" })).toHaveCount(0);
    await form.getByRole("button", { name: "Preview" }).click();
    const preview = page.locator("[data-minister-preview]");
    await expect(preview.getByText("Synthetic Teacher")).toBeVisible();
    await expect(preview.getByText("Youth work")).toBeVisible();
    await expect(preview.getByText("Baptist")).toBeVisible();
    await expect(preview).not.toContainText("@");
    await audit(page, "minister-preview", scheme);
    await page.keyboard.press("Escape");

    // On a wide screen the form stays inside the personal app and Preview is a dialog.
    await page.setViewportSize({ width: 1440, height: 900 });
    await audit(page, "minister-form", scheme);
    await form.getByRole("button", { name: "Preview" }).click();
    await expect(page.locator("[role=dialog][data-minister-preview]")).toBeVisible();
    await audit(page, "minister-preview", scheme);
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 390, height: 844 });

    await form.getByRole("switch", { name: "Paused" }).check();
    await form.getByRole("button", { name: "Save" }).click();
    await expect.poll(async () => (await saved(page)).paused).toBe(true);
    await page.reload();
    await expect(form.getByRole("switch", { name: "Paused" })).toBeChecked();
    for (const control of [form.getByRole("button", { name: "Save" }), form.getByRole("button", { name: "Teacher" }), form.getByRole("button", { name: "Remove Romanian" })]) {
      await expect(control).toBeVisible();
      expect((await control.boundingBox())!.height, String(control)).toBeGreaterThanOrEqual(44);
    }
    await form.getByRole("button", { name: "Remove profile" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove profile" }).click();
    await expect.poll(() => saved(page)).toBeNull();
    await expect(form.getByRole("radio", { name: "Not listed" })).toBeChecked();
    expect(problems).toEqual([]);
  });
}
