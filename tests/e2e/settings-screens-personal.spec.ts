import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Settings rework, part 1: Profile and Account (the reference pages, with their screens one level down), and Appearance. 390 px screenshots are written only when HARVEST_SHOTS_DIR is set.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
const headers = { origin };
// A one-pixel PNG: the browser crops it to 256 px and encodes WebP, which is what the upload sends.
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const dialog = (page: Page) => page.getByRole("dialog", { name: "Settings", exact: true });
const content = (page: Page) => dialog(page).locator("[data-settings-content]");
async function ready(page: Page) { await expect(page.locator("[data-hydrated=true]")).toBeVisible(); }
async function open(page: Page, key: string) { await page.goto(`/profile?settings=${key}`); await ready(page); await expect(dialog(page)).toBeVisible(); }
async function mailedCode(to: string) {
  let code = "";
  await expect.poll(async () => {
    const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    code = lines.map((line) => JSON.parse(line)).reverse().find((mail) => mail.to === to && mail.subject === "Confirm your new Harvest email address")?.text.match(/\b\d{6}\b/)?.[0] ?? "";
    return code.length;
  }).toBe(6);
  return code;
}
async function audit(page: Page, name: string, scheme: string) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme}`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} horizontal scroll`).toBe(true);
  if (shots) { mkdirSync(shots, { recursive: true }); await page.screenshot({ path: `${shots}/settings-${name}-390-${scheme}.png`, animations: "disabled" }); }
}
const stored = async (page: Page) => (await page.request.get("/api/account/profile")).json();

// One test per screen and scheme: each has the whole time limit to itself, so a slow machine does not fail a long walk.
for (const scheme of ["light", "dark"] as const) {
  for (const [key, name, check] of [
    ["profile", "profile-personal", async (page: Page) => {
      await expect(content(page).getByLabel("Display name")).toBeVisible();
      // No community joined: nothing to edit, so the Other profiles group is not offered.
      await expect(content(page).getByRole("button", { name: /^Community profiles/ })).toHaveCount(0);
    }],
    ["account", "account-list", async (page: Page) => {
      for (const label of ["Email address", "Language and region"]) await expect(content(page).getByRole("button", { name: label })).toBeVisible();
      await expect(content(page).getByRole("link", { name: "Purchases and receipts" })).toHaveAttribute("href", "/account/purchases");
    }],
    ["account/email", "account-email", async (page: Page) => { await expect(content(page).getByLabel("New email address")).toBeVisible(); }],
    ["account/language", "account-language", async (page: Page) => { await expect(content(page).getByLabel("App language")).toBeVisible(); await expect(content(page).getByText("Harvest itself is in English for now.")).toBeVisible(); }],
    ["appearance", "appearance", async (page: Page) => {
      await expect(content(page).getByRole("radiogroup", { name: "Themes" })).toBeVisible();
      await expect(content(page).getByText("Ministry theme")).toHaveCount(0);
    }],
  ] as const) {
    test(`Profile and Account pages and screens pass axe, ${scheme}: ${name}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await signIn(page);
      await open(page, key);
      await check(page);
      await audit(page, name, scheme);
    });
  }
}

test("Profile saves the bio and country by itself, and shows them again", async ({ page }) => {
  await signIn(page);
  // A new account has no name yet and the name cannot be empty, so a name is set first (as the profile specs do).
  expect((await page.request.put("/api/account/profile", { headers, data: { name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  await open(page, "profile");
  await content(page).getByLabel("Bio").fill("Paul Grant serves at Grace Church.");
  await content(page).getByLabel("Country").fill("Romania");
  await content(page).getByLabel("City").fill("Cluj");
  await expect.poll(async () => { const profile = await stored(page); return [profile.bio, profile.country, profile.cityRegion]; }).toEqual(["Paul Grant serves at Grace Church.", "Romania", "Cluj"]);
  await page.reload(); await ready(page);
  await expect(content(page).getByLabel("Country")).toHaveValue("Romania");
});

test("the photo is cropped to WebP in the browser, stored, shown, and removable", async ({ page }) => {
  await signIn(page);
  await open(page, "profile");
  await content(page).locator('input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await expect.poll(async () => (await stored(page)).image).toMatch(/^\/api\/account\/photo\/.+\?v=[0-9a-f]{12}$/);
  const image = (await stored(page)).image as string, response = await page.request.get(image);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/webp");
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  // The avatar in the header behind Settings follows at once, without a reload, and again when the photo is removed.
  const behind = () => page.locator("img").evaluateAll((images) => images.filter((one) => !one.closest("[role=dialog]")).map((one) => one.getAttribute("src")).filter((src) => src?.startsWith("/api/account/photo/")));
  await expect.poll(async () => new Set(await behind())).toEqual(new Set([image]));
  await expect(content(page).getByRole("button", { name: "Remove photo" })).toBeVisible();
  await content(page).getByRole("button", { name: "Remove photo" }).click();
  await expect.poll(async () => (await stored(page)).image).toBeNull();
  await expect.poll(behind).toEqual([]);
  // The server refuses anything that is not a plain WebP, even from a script.
  expect((await page.request.put("/api/account/photo", { headers: { ...headers, "Content-Type": "image/webp" }, data: png })).status()).toBe(400);
});

test("a browser that cannot write WebP, as on an iPhone, still sets the photo", async ({ page }) => {
  // The canvas answers a WebP request with a PNG, which is what such a browser does.
  await page.addInitScript(() => {
    const write = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (done, type, quality) { write.call(this, done, type === "image/webp" ? "image/png" : type, quality); };
  });
  await signIn(page);
  await open(page, "profile");
  await content(page).locator('input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await expect.poll(async () => (await stored(page)).image).toMatch(/^\/api\/account\/photo\/.+\?v=[0-9a-f]{12}$/);
  const response = await page.request.get((await stored(page)).image as string);
  expect([response.status(), response.headers()["content-type"]]).toEqual([200, "image/jpeg"]);
  // Neither "could not save" nor "this browser cannot prepare photos" (the other alert this person may see asks for a name).
  await expect(content(page).getByText(/Could not save the photo|This browser cannot prepare photos/)).toHaveCount(0);
});

test("the email changes with a code sent to the new address", async ({ page }) => {
  const email = await signIn(page), next = `new-${randomUUID()}@example.test`;
  await open(page, "account/email");
  await expect(content(page).getByTestId("current-email")).toHaveText(email);
  await content(page).getByLabel("New email address").fill(next);
  await content(page).getByRole("button", { name: "Send code" }).click();
  await content(page).getByLabel("Code").fill("000000");
  await content(page).getByRole("button", { name: "Confirm" }).click();
  await expect(content(page).getByRole("alert")).toContainText("wrong or has expired");
  await content(page).getByLabel("Code").fill(await mailedCode(next));
  await content(page).getByRole("button", { name: "Confirm" }).click();
  await expect(content(page).getByRole("status")).toContainText(next);
  await expect.poll(async () => (await stored(page)).email).toBe(next);
});

test("Purchases and receipts open from Account, and search finds the screens", async ({ page }) => {
  await signIn(page);
  await open(page, "account/purchases");
  await expect(content(page).getByRole("link", { name: /purchases/i })).toBeVisible();
  await page.getByTestId("settings-back-bar").getByRole("button", { name: "Account", exact: true }).click();
  await expect(page).toHaveURL(/[?&]settings=account(&|$)/);
  await open(page, "home");
  await page.getByRole("button", { name: "Search settings" }).first().click();
  await page.getByPlaceholder("Find a setting").fill("country");
  await page.getByRole("button", { name: "Profile", exact: true }).click();
  await expect(page).toHaveURL(/[?&]settings=profile(&|$)/);
});
