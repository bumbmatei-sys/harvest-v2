import { randomUUID } from "node:crypto";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn } from "./helpers/unified-nav";

// The glass rim (ui/glass-rim.tsx) is laid over the phone bar and the round + buttons. Its layer frosts whatever is painted before it, so no glyph or
// name may lie under it: the content is drawn above the glass. Synthetic data only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, hasTouch: true, viewport: { width: 390, height: 844 } });
const headers = { origin };
const parts = "[data-phone-dock] nav svg, [data-phone-create] svg, [data-dock-create] svg, [data-app-drawer] svg, [data-app-drawer] [data-app-label]";

/** The glyphs and names that have a frosting layer painted over them, in paint order at their own centre. */
const blurred = (page: Page) => page.evaluate((selector) => {
  // Every layer takes the pointer for this one look, so the ones that let presses through are seen too.
  const all = document.head.appendChild(document.createElement("style"));
  all.textContent = "*, *::before, *::after { pointer-events: auto !important; }";
  const frosts = (node: Element) => ["", "::before", "::after"].some((pseudo) => { const value = getComputedStyle(node, pseudo).backdropFilter; return Boolean(value) && value !== "none"; });
  const found = [...document.querySelectorAll(selector)].flatMap((part) => {
    const box = part.getBoundingClientRect();
    if (!box.width || !box.height) return [];
    const stack = document.elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2), at = stack.findIndex((node) => part === node || part.contains(node));
    if (at < 0) return [];
    const over = stack.slice(0, at).find((node) => !node.contains(part) && frosts(node));
    return over ? [`${part.closest("[aria-label]")?.getAttribute("aria-label") ?? part.textContent} under ${over.className}`] : [];
  });
  all.remove();
  return found;
}, parts);

async function glassDrawn(page: Page, host: string) {
  // The glass arrives after the page: without it there is nothing to look under.
  await expect(page.locator(`${host} [data-glass-rim] .lg-glass`).first()).toBeAttached({ timeout: 90_000 });
}
async function sharp(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    expect(await blurred(page), `${name} ${mode}`).toEqual([]);
  }
}

test("no glyph or name lies under the glass: ministry dock, drawer, community dock and personal dock", async ({ page }) => {
  test.skip(!unifiedNavOn, "the bottom bar ships with the unified menu");
  test.setTimeout(600_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/home`);
  await glassDrawn(page, "[data-app-dock-panel]");
  await glassDrawn(page, "[data-phone-create]");
  await sharp(page, "ministry dock");
  await page.getByRole("button", { name: "Open applications" }).click();
  await expect(page.locator("[data-app-drawer][data-expanded]")).toBeVisible();
  await page.waitForTimeout(600);
  await sharp(page, "ministry drawer");

  const slug = `sharp-${randomUUID().slice(0, 8)}`, endpoint = `/api/workspaces/${tenant}/communities`;
  const made = await (await page.request.post(endpoint, { headers, data: { name: "Young Adults", slug } })).json();
  expect((await page.request.post(`${endpoint}/${made.id}/publish`, { headers, data: { version: made.version, published: true } })).ok()).toBe(true);
  await page.goto(`/communities/${slug}/forum`);
  await glassDrawn(page, "[data-community-phone-bar]");
  await glassDrawn(page, "[data-dock-create]");
  await sharp(page, "community dock");

  expect((await page.request.post("/api/account/onboarding", { headers, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true); // finishes the first-run setup
  await page.goto("/account/welcome");
  await glassDrawn(page, "[data-app-dock-panel]");
  await sharp(page, "personal dock");
  await page.getByRole("button", { name: "Open applications" }).click();
  await expect(page.locator("[data-app-drawer][data-expanded]")).toBeVisible();
  await page.waitForTimeout(600);
  await sharp(page, "personal drawer");
});
