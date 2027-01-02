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
  const builder = page.locator("[data-builder-screen]"), drawer = page.locator("[data-builder-drawer]");
  // Each suggested section is a faint row with its own Add; no place is suggested for a missionary.
  const suggested = builder.locator("[data-builder-suggested] button");
  await expect(suggested).toHaveCount(5);
  for (let added = 0; added < 5; added += 1) { await suggested.first().click(); await expect(drawer).toBeVisible(); await page.keyboard.press("Escape"); await expect(drawer).toHaveCount(0); }
  await expect(builder.locator("[data-builder-block]")).toHaveCount(5);
  await page.locator("[data-builder-add]").click();
  await page.locator('[data-builder-tile="text"]').click();
  await drawer.getByLabel("Heading").fill("Where we serve");
  await drawer.getByRole("textbox", { name: "Text", exact: true }).fill("Villages in the north.\nVisitors are welcome.");
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).include("[data-builder-drawer]").disableRules(["target-size"]).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await page.keyboard.press("Escape");

  const endpoint = `/api/workspaces/${tenant}/link-in-bio`;
  await expect.poll(async () => ((await (await page.request.get(endpoint)).json()).draft.blocks as { type: string }[]).map((block) => block.type))
    .toEqual(["about", "message", "giving", "contacts", "share", "text"]);
});

test("a pasted address gets https://, a name and an icon by itself", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Paste Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.locator("[data-builder-add]").click();
  await page.locator('[data-builder-tile="link"]').click();
  const row = page.locator("[data-builder-drawer]"), url = row.getByLabel("Link", { exact: true });
  await url.fill("instagram.com/openfields");
  await url.blur();
  // https:// stands fixed before the field; a pasted one is not doubled.
  await expect(url).toHaveValue("instagram.com/openfields");
  await url.fill("https://instagram.com/openfields");
  await url.blur();
  await expect(url).toHaveValue("instagram.com/openfields");
  await expect(row.getByLabel("Label", { exact: true })).toHaveValue("");
  await expect(row.getByLabel("Label", { exact: true })).toHaveAttribute("placeholder", "Instagram");
  // One over the limit is not cut short: it stays whole and the field says it is wrong.
  await url.fill(`https://example.org/${"a".repeat(2100)}`);
  await url.blur();
  await expect(url).toHaveValue(`example.org/${"a".repeat(2100)}`);
  await expect(url).toHaveAttribute("aria-invalid", "true", { timeout: 30_000 });
});

test("a label the person has tapped is never filled, and every link field adds https://", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 320, height: 720 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Tap Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  // At 320 without a cover, "Add cover" is clear of the photo circle.
  const cover = (await page.locator('[data-image-slot="cover"]').boundingBox())!, photo = (await page.locator('[data-image-slot="circle"]').boundingBox())!;
  expect(photo.y).toBeGreaterThanOrEqual(cover.y + cover.height);
  await page.locator("[data-builder-add]").click();
  await page.locator('[data-builder-tile="link"]').click();
  const drawer = page.locator("[data-builder-drawer]"), label = drawer.getByLabel("Label", { exact: true }), url = drawer.getByLabel("Link", { exact: true });
  await url.pressSequentially("example.org");
  await label.click();
  await label.pressSequentially("Watch");
  await expect(url).toHaveValue("example.org/");
  await expect(label).toHaveValue("Watch");
  await page.keyboard.press("Escape");
  await page.locator("[data-builder-add]").click();
  await page.locator('[data-builder-tile="countdown"]').click();
  const address = drawer.locator('input[inputmode="url"]');
  await address.fill("https://example.org/supper");
  await address.blur();
  await expect(address).toHaveValue("example.org/supper");
});


test("a block that shows the page's one thing is offered once", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Once Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  for (const type of ["about", "services", "locations", "contacts", "share"]) {
    await page.locator("[data-builder-add]").click();
    const tile = page.locator(`[data-builder-tile="${type}"]`);
    await expect(tile).toBeEnabled();
    await tile.click();
    await page.keyboard.press("Escape");
    await page.locator("[data-builder-add]").click();
    await expect(tile).toBeDisabled();
    await page.keyboard.press("Escape");
  }
});

test("with events on, Events is the one block for events: no separate Featured event", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Events Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.locator("[data-builder-add]").click();
  await expect(page.locator('[data-builder-tile="events"]')).toBeVisible();
  await expect(page.locator('[data-builder-tile="event"]')).toHaveCount(0);
});

test("on a computer a grey line in Add block says why", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Menu Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.getByRole("button", { name: /Links and blocks/ }).or(page.getByRole("link", { name: /Links and blocks/ })).first().click();
  const more = page.getByRole("button", { name: "Add block" }).first();
  await more.click();
  await page.getByRole("menuitem", { name: /^About/ }).click();
  await more.click();
  const about = page.getByRole("menuitem", { name: /^About/ });
  await expect(about).toBeDisabled();
  await expect(about.getByText("Added", { exact: true }).first()).toBeVisible();
});
