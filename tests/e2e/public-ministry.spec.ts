import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

const expect = baseExpect.configure({ timeout: 20000 });
// The public ministry page (founder reference docs/design/public-page): header, hero, tabs, share dialog and floating pill, at 390 and 1440 px in both schemes.
test.use({ actionTimeout: 20000, reducedMotion: "reduce" });
const evidence = process.env.FOUNDER_SHOTS ?? "docs/screenshots/public-ministry";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const post = (page: Page, url: string, data: unknown = {}) => page.request.post(url, { headers: { origin }, data });
const step = (page: Page, name: string) => { const label = new RegExp(`^${name}\\s+(Done|Current step|Needs attention|Not started|Completed|Upcoming)`);
  return page.getByRole("button", { name: label }).or(page.getByRole("link", { name: label })).or(page.getByRole("tab", { name: label })).first(); };
const saved = (page: Page) => expect(page.locator('[data-save-state="saved"]:visible, [role="status"]:has-text("Draft saved.")').first()).toBeVisible();

test("public ministry page", async ({ page, browser }) => {
  test.setTimeout(600000);
  const handle = `open-fields-${Date.now().toString(36)}`;
  await mkdir(evidence, { recursive: true });
  await signIn(page);
  const tenant = (await (await post(page, "/api/workspaces", { name: "Open Fields Ministry", audience: "church" })).json()).tenantId as string;
  await page.context().setExtraHTTPHeaders({});
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.getByLabel("Short bio (one line)").fill("Preaching the Gospel. Making disciples.");
  await page.locator('[data-testid="cover-input"]').first().setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("Cover updated.").first()).toBeVisible({ timeout: 90_000 });
  await page.locator('[data-testid="cover-input"]').nth(1).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("Photo updated.").first()).toBeVisible({ timeout: 90_000 });
  await step(page, "Links and blocks").click();
  await page.getByRole("button", { name: "Add link", exact: true }).click();
  await page.getByLabel("Label").first().fill("Watch services");
  await page.getByLabel("Link (https)").first().fill("https://example.org/watch");
  await step(page, "Publish").click();
  await page.getByLabel("Address name").fill(handle);
  await expect(page.getByText("Available.")).toBeVisible();
  await page.getByRole("button", { name: "Save draft" }).click();
  await saved(page);
  await page.getByRole("button", { name: "Publish", exact: true }).first().click();
  await expect(page.getByText("Published.", { exact: true }).first()).toBeVisible({ timeout: 90_000 });

  // Two public events, one in person and one online, and one that stays private.
  const day = (days: number, hour: number) => new Date(Date.now() + days * 86_400_000 + hour * 3_600_000).toISOString();
  const slugs: string[] = [];
  for (const [title, online, listed] of [["Sunday gathering", false, true], ["Christmas prayer night", true, true], ["Staff retreat", false, false]] as const) {
    const id = crypto.randomUUID();
    const base = { version: 0, title, description: `${title}: worship together and share a meal.`, timeZone: "America/New_York", startsAt: day(slugs.length + 3, 10), endsAt: day(slugs.length + 3, 12), capacity: 40, joinUrl: null, location: "12 Main Street, Orlando" };
    expect((await page.request.put(`/api/workspaces/${tenant}/events/${id}`, { headers: { origin }, data: base })).status()).toBe(200);
    expect((await page.request.patch(`/api/workspaces/${tenant}/events/${id}`, { headers: { origin }, data: { action: "publish", version: 1 } })).status()).toBe(200);
    const listing = await page.request.put(`/api/workspaces/${tenant}/events/${id}/public-page`, { headers: { origin }, data: { listed, online } });
    expect(listing.status()).toBe(200);
    if (listed) slugs.push((await listing.json()).slug);
  }

  const visitor = await browser.newContext({ baseURL: origin, reducedMotion: "reduce" });
  const pub = await visitor.newPage();
  await expect(async () => { expect((await pub.goto(`/l/${handle}/ministry`))?.status()).toBe(200); }).toPass();
  await expect(pub.getByRole("heading", { name: "Open Fields Ministry", level: 1 })).toBeVisible();
  await expect(pub.getByText(`@${handle}`).first()).toBeVisible();
  await expect(pub.getByRole("tab")).toHaveCount(3);
  // Events: date-box rows (listed events only), the All / In person / Online chips and the detail sheet. A signed-out visitor is sent to sign in to RSVP.
  await expect(pub.getByRole("button", { name: /Sunday gathering/ })).toBeVisible();
  await expect(pub.getByText("Staff retreat")).toHaveCount(0);
  await pub.getByRole("tab", { name: "Events" }).click();
  await pub.getByRole("button", { name: "Online", exact: true }).click();
  await expect(pub.getByRole("button", { name: /Christmas prayer night/ })).toBeVisible();
  await expect(pub.getByRole("button", { name: /Sunday gathering/ })).toHaveCount(0);
  await pub.getByRole("button", { name: "In person", exact: true }).click();
  await expect(pub.getByRole("button", { name: /Sunday gathering/ })).toBeVisible();
  await pub.getByRole("button", { name: /Sunday gathering/ }).click();
  await expect(pub.getByRole("dialog").getByText("12 Main Street, Orlando")).toBeVisible();
  await expect(pub.getByRole("dialog").getByRole("link", { name: "Sign in to RSVP" })).toHaveAttribute("href", new RegExp(`/sign-in\\?next=.*events%2F${slugs[0]}`));
  await pub.keyboard.press("Escape");
  await pub.getByRole("tab", { name: "Overview" }).click();
  // The event's own page: the online event never shows a place.
  expect((await pub.goto(`/l/${handle}/events/${slugs[1]}`))?.status()).toBe(200);
  await expect(pub.getByRole("heading", { name: "Christmas prayer night", level: 1 })).toBeVisible();
  await expect(pub.getByText("Main Street")).toHaveCount(0);
  expect((await pub.goto(`/l/${handle}/events/no-such-event`))?.status()).toBe(404);
  await pub.goto(`/l/${handle}/ministry`);
  // The signed-in owner is not admitted to the event through a community, so RSVP answers the members-only line.
  const own = await page.context().newPage();
  await own.goto(`/l/${handle}/events/${slugs[0]}`);
  await own.getByRole("button", { name: "Going", exact: true }).click();
  await expect(own.getByText("Only members can RSVP.")).toBeVisible();
  await own.close();
  // Share dialog shows the public link with Copy.
  await pub.getByRole("button", { name: "Share" }).click();
  await expect(pub.getByRole("dialog").getByRole("textbox")).toHaveValue(new RegExp(`/(?:@|l/)${handle}$`));
  await expect(pub.getByRole("button", { name: "Copy link" })).toBeVisible();
  await pub.keyboard.press("Escape");
  for (const scheme of ["light", "dark"] as const) {
    await pub.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await pub.reload();
    await expect(pub.getByRole("heading", { level: 1 })).toBeVisible();
    for (const [label, width, height] of [["390", 390, 844], ["1440", 1440, 900]] as const) {
      await pub.setViewportSize({ width, height });
      await settleForAxe(pub);
      const found = (await new AxeBuilder({ page: pub }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
      expect(found.map((v) => `${label}/${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      expect(await pub.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await pub.screenshot({ path: `${evidence}/ministry-${label}-${scheme}.png`, fullPage: true });
    }
  }
  await visitor.close();
});
