import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { discoverAdmin } from "./helpers/discover";
import { publicEvent, publishHost } from "./helpers/public-events";

// Discover > Events: a shelf on All, the Events chip with date chips and search, cards that open the public event page. Made-up events. Pictures (390 light and dark, 1440) are written only with HARVEST_E2E_SHOTS: =1 for test-results, or a folder; never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const shots = process.env.HARVEST_E2E_SHOTS, dir = shots === "1" ? "test-results/discover-events" : shots;

async function audit(page: Page, name: string) {
  for (const [width, mode] of [[390, "light"], [390, "dark"], [1440, "light"]] as const) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${width} ${mode} sideways scroll`).toBe(true);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${width} ${mode} axe`).toEqual([]);
    if (dir) await page.screenshot({ path: `${dir}/events-${name}-${width}-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
}

test("Discover shows upcoming public events: shelf on All, the Events view, date chips and search", async ({ page, browser }) => {
  test.setTimeout(400_000);
  if (dir) await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const stamp = randomUUID().slice(0, 6), handle = `grace-${stamp}`;
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const admin = await discoverAdmin();
  try {
    await publishHost(admin, page, tenant, handle, "Grace Community Church");
    // Round hours, `days` from now, at different places.
    const at = (days: number, hour: number) => { const date = new Date(Date.now() + days * 86_400_000); date.setUTCHours(hour, 0, 0, 0); return date; };
    const events: [string, number, number, string | null][] = [["Church picnic", 1, 10, "Riverside Park"], ["Online prayer night", 2, 19, null], ["Young adults supper", 3, 18, "Fellowship Hall"],
      ["Marriage evening", 4, 19, "Room 2"], ["Food bank morning", 5, 9, "12 Mill Lane"], ["Baptism service", 6, 11, "Main sanctuary"], ["Youth weekend", 20, 17, "Cedar Lodge"], ["Choir concert", 60, 18, "Town hall"]];
    const slugs: string[] = [];
    for (const [title, days, hour, location] of events) slugs.push((await publicEvent(page, tenant, title, at(days, hour), { location, online: location === null })).slug);

    await page.goto("/discover");
    // On a phone, "All" shows two under the shared section header; a wide screen's shelf shows six.
    const group = page.locator('[data-home-group="discover-events"]');
    await expect(group.locator('[data-discover-row="events"]')).toHaveCount(2);
    await expect(page.getByText("Nothing listed yet").filter({ visible: true })).toHaveCount(0);
    await audit(page, "all");
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator("[data-discover-event-shelf] li")).toHaveCount(6);
    await page.setViewportSize({ width: 390, height: 844 });
    await group.getByRole("link", { name: "View all events" }).click();
    await expect(page).toHaveURL(/type=event/);
    const view = page.locator("[data-discover-phone]"), cards = view.locator('[data-discover-row="events"]');
    await expect(cards).toHaveCount(8);
    await expect(cards.filter({ hasText: "Online prayer night" })).toContainText("Grace Community Church");
    await expect(cards.filter({ hasText: "Church picnic" })).toContainText(/· 10:00 AM (UTC|GMT[+-]?[\d:]*|[A-Z]{3,5}) · Grace Community Church/);
    // The first row sits 12 to 16px under the date chips.
    const gap = async () => Math.round((await cards.first().boundingBox())!.y - (await view.getByRole("link", { name: "This week" }).boundingBox())!.y - (await view.getByRole("link", { name: "This week" }).boundingBox())!.height);
    expect(await gap()).toBeGreaterThanOrEqual(12);
    expect(await gap()).toBeLessThanOrEqual(16);
    await expect(cards.filter({ hasText: "Church picnic" }).getByRole("link")).toHaveAttribute("href", `/l/${handle}/events/${slugs[0]}`);
    await audit(page, "events");
    // On the narrowest phone the church's name is whole: the line takes a second one.
    await page.setViewportSize({ width: 360, height: 844 });
    expect(await cards.locator('[data-slot="item-description"] span').evaluateAll((spans) => spans.filter((span) => span.scrollWidth > span.clientWidth).map((span) => span.textContent))).toEqual([]);
    await page.setViewportSize({ width: 390, height: 844 });
    await view.getByRole("link", { name: "This week" }).click();
    await expect(cards).toHaveCount(6);
    await view.getByRole("link", { name: "Upcoming" }).click();
    await expect(cards).toHaveCount(8);
    await view.getByRole("searchbox", { name: "Search events" }).fill("choir");
    await view.getByRole("searchbox", { name: "Search events" }).press("Enter");
    await expect(cards).toHaveCount(1);
    await view.getByRole("searchbox", { name: "Search events" }).fill("nothing like this");
    await view.getByRole("searchbox", { name: "Search events" }).press("Enter");
    await expect(view.getByText("No events match")).toBeVisible();
    // A ministry whose page is Unlisted keeps its events out of Discover, listed event page or not.
    const context = await browser.newContext({ baseURL: origin }), quiet = await context.newPage();
    await signIn(quiet);
    const made = await quiet.request.post("/api/workspaces", { headers: { origin }, data: { name: "Quiet Chapel", audience: "church" } });
    expect(made.ok(), await made.text()).toBe(true);
    const hidden = (await made.json() as { tenantId: string }).tenantId;
    await publishHost(admin, quiet, hidden, `quiet-${stamp}`, "Quiet Chapel");
    await admin.q("update bio_pages set visibility = 'unlisted' where tenant_id = $1", [hidden]);
    await publicEvent(quiet, hidden, "Quiet retreat", at(2, 10));
    await context.close();
    await page.goto("/discover?type=event&q=Quiet%20retreat");
    await expect(view.getByText("No events match")).toBeVisible();
    // A row opens the event's own public page.
    await page.goto("/discover?type=event&q=Church%20picnic");
    await cards.getByRole("link").first().click();
    await expect(page.getByRole("heading", { name: "Church picnic", level: 1 })).toBeVisible();
    // A zero character in the address is dropped, not a failed page.
    expect((await page.request.get("/discover?type=event&q=a%00b")).status()).toBe(200);
    expect((await page.request.get("/discover?q=a%00b")).status()).toBe(200);
    // A search that cannot be read says so on Events, and leaves the shelf off All.
    await admin.q("revoke execute on function public.public_event_search(text, timestamptz, timestamptz, timestamptz, uuid, integer) from harvest_app");
    try {
      await page.goto("/discover?type=event");
      await expect(view.getByText("Search is unavailable")).toBeVisible();
      await expect(view.getByRole("link", { name: "Try again" })).toBeVisible();
      await expect(view.getByText("No events match")).toHaveCount(0);
      expect((await page.goto("/discover"))!.status()).toBe(200);
      await expect(page.locator('[data-home-group="discover-events"]')).toHaveCount(0);
    } finally {
      await admin.q("grant execute on function public.public_event_search(text, timestamptz, timestamptz, timestamptz, uuid, integer) to harvest_app");
    }
  } finally {
    await admin.end();
  }
});
