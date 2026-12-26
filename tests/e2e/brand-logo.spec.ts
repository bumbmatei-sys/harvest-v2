import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { settleForAxe } from "./helpers/settle";

// U01-03 and U01-04: the sign-in first screen has no theme controls and the pixel wheat; the installed-app icons are the blue tile (PNG, right sizes, a full-bleed
// maskable one); the old wheat-with-roots file is gone. Screenshots go to BRAND_SHOTS (never committed).
test.use({ reducedMotion: "reduce" });
const shots = process.env.BRAND_SHOTS ?? "test-results/brand";

async function textBelow12(page: Page) {
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>("main *")].filter((el) => {
    const own = [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim());
    const style = getComputedStyle(el), box = el.getBoundingClientRect();
    return own && box.width > 0 && box.height > 0 && style.visibility !== "hidden" && parseFloat(style.fontSize) < 12;
  }).map((el) => `${el.tagName} ${el.textContent!.trim().slice(0, 30)}`));
}

for (const scheme of ["light", "dark"] as const) {
  test(`sign-in first screen at 390, ${scheme}: the pixel wheat, no theme controls, 44px targets, text from 12px`, async ({ page }) => {
    await mkdir(shots, { recursive: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto("/sign-in");
    await expect(page.getByRole("heading", { name: "Welcome to Harvest" })).toBeVisible();
    // No theme control of any kind (themes live in Settings > Appearance only).
    await expect(page.getByRole("button", { name: /day|night|theme|dark mode|light mode/i })).toHaveCount(0);
    await expect(page.getByRole("combobox")).toHaveCount(0);
    // The shared mark: the new file, loaded, and the old one nowhere.
    const logo = page.locator('main img[src*="harvest-wheat"]').filter({ visible: true });
    await expect(logo).toHaveCount(1);
    expect(await logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(page.locator('img[src*="harvest-logo"]')).toHaveCount(0);
    for (const target of [page.getByLabel("Email address"), page.getByRole("button", { name: "Continue", exact: true })]) expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    expect(await textBelow12(page)).toEqual([]);
    // Measure on a settled page: fonts loaded and two frames drawn (a cold first load can still be swapping its font when the heading first shows).
    await page.evaluate(async () => { await document.fonts.ready; await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
    // No horizontal overflow; when there is some, the message names the elements reaching past the edge. The shapes inside a drawing are left out:
    // the landscape is cropped by its own box, so its hills are wider than the screen and never seen there.
    expect(await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth - innerWidth, past: [...document.querySelectorAll("body *")].filter((el) => !el.parentElement?.closest("svg") && el.getBoundingClientRect().right > innerWidth + 0.5).map((el) => `${el.tagName}.${String(el.className).slice(0, 40)} ${Math.round(el.getBoundingClientRect().right)}`) })), "overflow").toEqual({ scroll: expect.any(Number), past: [] });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
    await page.screenshot({ path: `${shots}/sign-in-390-${scheme}.png`, fullPage: true });
  });
}

test("the installed app icon is the blue tile; the manifest has any and maskable icons of the right size", async ({ page, request }) => {
  await mkdir(shots, { recursive: true });
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  const icons = manifest.icons as { src: string; sizes: string; type: string; purpose?: string }[];
  expect(icons.map((icon) => `${icon.sizes} ${icon.purpose}`)).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
  for (const icon of icons) {
    const response = await request.get(icon.src);
    expect(response.status(), icon.src).toBe(200);
    const bytes = await response.body();
    const [width, height] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
    expect(`${width}x${height}`, icon.src).toBe(icon.sizes);
    // Never a quantised palette (colour type 3): the "any" tile is RGBA (6) and the maskable icon opaque RGB (2).
    expect(bytes[25], icon.src).toBe(icon.purpose === "maskable" ? 2 : 6);
  }
  // Decoded in the browser as well: the maskable icon is opaque edge to edge, the "any" tile keeps transparent rounded corners.
  await page.goto("/sign-in");
  const corners = await page.evaluate(async (sources) => Promise.all(sources.map(async (src) => {
    const img = new Image(); img.src = src; await img.decode();
    const canvas = document.createElement("canvas"); canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
    const context = canvas.getContext("2d")!; context.drawImage(img, 0, 0);
    return [[0, 0], [img.naturalWidth - 1, 0], [0, img.naturalHeight - 1], [img.naturalWidth - 1, img.naturalHeight - 1]].map(([x, y]) => context.getImageData(x, y, 1, 1).data[3]);
  })), icons.map((icon) => icon.src));
  corners.forEach((alphas, index) => expect(alphas, icons[index].src).toEqual(icons[index].purpose === "maskable" ? [255, 255, 255, 255] : [0, 0, 0, 0]));
  expect((await request.get("/icons/apple-touch-icon-180.png")).status()).toBe(200);
  expect((await request.get("/brand/harvest-logo.png")).status()).toBe(404);
  // The touch icon and the tab icon the pages declare.
  await page.goto("/sign-in");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", /apple-touch-icon-180\.png/);
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", /icon-192\.png/);
  // Evidence: the installed icon as the home screen shows it (the "any" tile, then the maskable one under a phone's rounded mask).
  await page.setViewportSize({ width: 390, height: 300 });
  await page.setContent(`<body style="margin:0;display:flex;gap:24px;align-items:center;justify-content:center;height:300px;background:#f4f4f5"><img src="${new URL("/icons/icon-512.png", page.url()).href}" width="128" height="128"><img src="${new URL("/icons/icon-maskable-512.png", page.url()).href}" width="128" height="128" style="border-radius:28px"></body>`);
  await page.waitForFunction(() => [...document.images].every((img) => img.complete && img.naturalWidth > 0));
  await page.screenshot({ path: `${shots}/installed-icon-390.png` });
});
