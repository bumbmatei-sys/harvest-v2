import { mkdir } from "node:fs/promises";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { unifiedNavOn, openPageMenu, closePageMenu } from "./helpers/unified-nav";

// The founder's People reference (docs/design/mobile-unified-workspace/people-reference.html) at 390: the same screens, light and dark, for a side-by-side with the
// reference render. Synthetic data and the local test database only. Screenshots go to UNIFIED_NAV_SHOTS (default test-results/unified-nav), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const dir = `${process.env.UNIFIED_NAV_SHOTS ?? "test-results/unified-nav"}/ref`;

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
}

test("reference screens at 390: People empty and with items, the menu, the ••• and filter sheets, Fundraising, Home, Inbox", async ({ page }) => {
  test.skip(!unifiedNavOn, "the earlier phone menu is on");
  test.setTimeout(600_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true); // the greeting uses the profile's first name
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, api = `/api/workspaces/${tenant}`;
  const shoot = async (name: string) => { for (const mode of ["light", "dark"] as const) { await scheme(page, mode); await page.waitForTimeout(200); await page.screenshot({ path: `${dir}/${name}-${mode}.png` }); } await scheme(page, "light"); };
  const ready = async () => { await expect(page.locator("main#main-content")).toBeVisible(); await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined); };

  await page.goto(`${root}/crm/people`); await ready();
  await expect(page.locator("[data-phone-fab]"), "an empty list shows no floating button").toHaveCount(0);
  await shoot("people-empty");
  await openPageMenu(page); await shoot("people-menu"); await closePageMenu(page);

  for (const name of ["Anna Wilson", "David Popescu", "Rachel Adams", "Daniel Martin", "Sarah Johnson", "James Carter", "Emily Brown"]) {
    expect((await page.request.post(`${api}/contacts`, { headers: { origin }, data: { name, email: `${name.toLowerCase().replace(" ", ".")}@example.invalid` } })).ok()).toBe(true);
  }
  await page.goto(`${root}/crm/people`); await ready();
  await expect(page.locator("[data-phone-fab]"), "a list with items shows the floating button").toBeVisible();
  await shoot("people-items");
  await page.getByRole("button", { name: "More actions" }).click();
  await expect(page.locator("[data-slot=phone-sheet]")).toBeVisible();
  await shoot("people-more-sheet");
  await page.keyboard.press("Escape");
  await page.locator("[data-phone-slot=chips-end] button").first().click();
  await page.waitForTimeout(500);
  await expect(page.locator("[data-slot=phone-sheet]").getByText("Sort & filter")).toBeVisible();
  await shoot("people-filter-open");
  await page.getByRole("button", { name: "More filters" }).click();
  await page.waitForTimeout(500);
  await shoot("people-filter-builder");
  await page.keyboard.press("Escape");

  await page.goto(`${root}/giving/fundraising`); await ready(); await shoot("fundraising");
  await page.goto(`${root}/home`); await ready(); await shoot("home");

  // Home Calendar (the day's events and due tasks, "+ Event", and the calendar connection behind the ••• sheet) and a converted list screen's ••• sheet, filled with synthetic data.
  const left = new Date().setUTCHours(24, 0, 0, 0) - Date.now();
  if (left > 10 * 60_000) {
    for (const [title, share] of [["Prayer gathering", 1 / 3], ["Team planning", 2 / 3]] as const) {
      const id = crypto.randomUUID(), start = Date.now() + Math.max(Math.floor(left * share), 5 * 60_000);
      await page.request.put(`${api}/events/${id}`, { headers: { origin }, data: { version: 0, title, description: "", timeZone: "UTC", capacity: 40, reminderMinutes: null, joinUrl: null, startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString() } });
      await page.request.patch(`${api}/events/${id}`, { headers: { origin }, data: { action: "publish", version: 1 } });
    }
  }
  await page.goto(`${root}/calendar`); await ready(); await shoot("home-calendar");
  await page.locator("[data-home-calendar-phone] [data-phone-more]").click(); await expect(page.getByRole("button", { name: "Connect calendar" })).toBeVisible(); await shoot("home-calendar-more");
  // The Connect calendar sheet is modal: focus moves into it, the page behind is inert, and focus returns to the ••• on close.
  await page.getByRole("button", { name: "Connect calendar" }).click();
  const calendarSheet = page.getByRole("dialog", { name: "Connect calendar" });
  await expect(calendarSheet).toBeFocused();
  await expect(page.locator("[data-home-calendar-phone]")).toHaveJSProperty("inert", true);
  await page.keyboard.press("Escape");
  await expect(calendarSheet).toHaveCount(0);
  await expect(page.locator("[data-home-calendar-phone] [data-phone-more]")).toBeFocused();
  // The account menu and the create menu are the same bottom sheet as every other phone menu.
  await page.goto(`${root}/crm/people`); await ready();
  await page.locator("[data-phone-account]").getByRole("button", { name: "Account menu" }).click(); await expect(page.locator("[data-sheet-menu] [data-sheet-title]")).toBeVisible(); await shoot("account-sheet");
  await page.keyboard.press("Escape");
  await page.goto(`${root}/home`); await ready();
  await page.locator("[data-phone-fab]").click(); await expect(page.getByRole("dialog", { name: "Create" })).toBeVisible(); await shoot("create-sheet");
  await page.keyboard.press("Escape");
  await page.goto(`${root}/campaigns`); await ready();
  await page.locator("[data-phone-more]:visible").click(); await expect(page.getByRole("link", { name: "Drafts" })).toBeVisible(); await shoot("campaigns-more");
  await page.keyboard.press("Escape");
  await page.goto(`${root}/social/inbox`); await ready(); await shoot("inbox");
});
