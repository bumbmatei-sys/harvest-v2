import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The phone's top row (founder, 31 December 2026): the profile picture on the left, the title in the middle of the screen, the bell on the right,
// nothing drawn around the picture or the bell. Both apps; inside a community the header stays as it was. Synthetic data only.
const folder = process.env.B1_SHOTS ?? "audit-shots";

async function row(page: Page, label: string, options: { bell?: boolean } = {}) {
  const top = page.locator("[data-top-row]").filter({ visible: true });
  await expect(top, label).toHaveCount(1);
  const width = page.viewportSize()!.width;
  const picture = (await top.locator("[data-phone-account] span[aria-hidden]").first().boundingBox())!;
  expect(Math.abs(picture.x - 16), `${label}: picture on the page edge, ${picture.x}`).toBeLessThanOrEqual(1);
  const title = (await top.locator("[data-phone-identity]").boundingBox())!;
  expect(Math.abs(title.x + title.width / 2 - width / 2), `${label}: title in the middle of the screen`).toBeLessThanOrEqual(1);
  expect(title.x, `${label}: title clear of the picture`).toBeGreaterThanOrEqual(picture.x + picture.width);
  const buttons = [top.locator("[data-phone-account] [data-button], button[data-phone-account]").first()];
  if (options.bell !== false) {
    const bell = top.locator("[data-phone-notifications]");
    // The bell's drawing is swapped once its own chunk arrives, so its box is asked for until it has one.
    let icon = { x: 0, y: 0, width: 0, height: 0 };
    await expect.poll(async () => { const box = await bell.locator("svg").first().boundingBox(); if (box) icon = box; return Boolean(box); }, { message: `${label}: bell drawn` }).toBe(true);
    expect(Math.abs(icon.x + icon.width - (width - 16)), `${label}: bell on the page edge`).toBeLessThanOrEqual(1);
    expect(Math.round(icon.width), `${label}: bell 24px`).toBe(24);
    expect(title.x + title.width, `${label}: title clear of the bell`).toBeLessThanOrEqual(icon.x);
    buttons.push(bell);
  }
  for (const button of buttons) {
    const box = (await button.boundingBox())!;
    expect(Math.min(box.width, box.height), `${label}: 44px`).toBeGreaterThanOrEqual(44);
    expect(await button.evaluate((element) => [element, element.parentElement!].flatMap((node) => [getComputedStyle(node), getComputedStyle(node, "::before")])
      .map((style) => `${style.backgroundColor} ${style.boxShadow} ${style.backgroundImage}`).filter((look) => look !== "rgba(0, 0, 0, 0) none none")), `${label}: nothing around`).toEqual([]);
  }
  await expect(top.locator("[data-ministry-mark]"), `${label}: no ministry square`).toHaveCount(0);
  // Every screen's top-row title shares one size (founder, 1 January 2027).
  expect(await top.locator("[data-phone-destination]").evaluate((el) => getComputedStyle(el).fontSize), `${label}: title size`).toBe("17px");
}

/** Waits until the bottom bar's sliding selection marker settles on its active item after a resize. */
async function settleDock(page: Page, label: string) {
  const bar = page.locator("[data-phone-tabs]");
  if ((await bar.count()) === 0) return;
  const chosen = bar.locator("[data-dock-chosen]");
  if ((await chosen.count()) !== 1) return;
  await expect.poll(async () => bar.evaluate((row) => {
    const item = row.querySelector<HTMLElement>("[data-dock-chosen]");
    const pill = row.querySelector<HTMLElement>("[data-glass-selection]");
    if (!item || !pill) return 0;
    const a = item.getBoundingClientRect(), b = pill.getBoundingClientRect();
    return Math.abs((a.x + a.width / 2) - (b.x + b.width / 2));
  }), { message: `${label}: dock marker centered` }).toBeLessThan(1.5);
}

test("phone top row: picture, title in the middle, bell, in both apps; a community keeps its header", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir(folder, { recursive: true });
  await signIn(page);
  expect((await page.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church of the Open Door", audience: "church" } })).json()).tenantId as string;
  // People with no picture, so the pictures show the initials on the list colours.
  for (const name of ["Anna Synthetic", "Ben Synthetic", "Carla Synthetic", "Dan Synthetic"]) expect((await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name } })).ok()).toBe(true);
  const slug = `top-${Date.now().toString(36)}`;
  const community = (await (await page.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "Youth Group", slug } })).json()) as { id: string };
  const api = `/api/workspaces/${tenant}/communities/${community.id}`;
  const current = (await (await page.request.get(api)).json()) as { version: number };
  expect((await page.request.post(`${api}/publish`, { headers: { origin }, data: { version: current.version, published: true } })).ok()).toBe(true);
  const screens = [
    ["home", `/workspaces/${tenant}/home`], ["people", `/workspaces/${tenant}/crm/people`], ["forms", `/workspaces/${tenant}/crm/forms`],
    ["inbox", `/workspaces/${tenant}/social/inbox`], ["communities", `/workspaces/${tenant}/communities`], ["personal-home", "/account/welcome"], ["personal-calendar", "/account/calendar"], ["personal-directory", "/account/churches"],
  ] as const;
  for (const [name, path] of screens) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await expect(page.locator("[data-top-row]").filter({ visible: true }), name).toHaveCount(1, { timeout: 180_000 });
    await expect(page.locator("[data-top-row] [data-phone-notifications] svg").first(), name).toBeVisible({ timeout: 60_000 });
    for (const width of [320, 360, 430, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await row(page, `${name} ${width}`);
    }
    for (const mode of ["light", "dark"] as const) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await page.waitForTimeout(500);
      await row(page, `${name} 390 ${mode}`);
      for (const width of [390, 360]) {
        await page.setViewportSize({ width, height: 844 });
        await page.waitForTimeout(250);
        await settleDock(page, `${name} ${width} ${mode}`);
        await page.screenshot({ caret: "initial", path: `${folder}/top-${name}-${width}-${mode}.png` });
      }
      await page.setViewportSize({ width: 390, height: 844 });
    }
    await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });
  }
  await page.goto(`/communities/${slug}/forum`);
  await expect(page.locator("[data-phone-post], [data-forum-phone]").first()).toBeVisible({ timeout: 180_000 });
  await expect(page.locator("[data-top-row]")).toHaveCount(0);
  await page.screenshot({ caret: "initial", path: `${folder}/top-community-390.png` });
});
