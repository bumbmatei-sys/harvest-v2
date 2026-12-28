import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Personal Saved / Pins (navigation reference, Personal -> Saved): filter chips, search, links to each item's real screen,
// and unpin with optimistic rollback and destructive alert on failure. Synthetic data only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

async function audit(page: Page, name: string, scope = "main") {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => {
      const root = document.documentElement;
      root.dataset.theme = value;
      root.classList.toggle("dark", value === "dark");
    }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).include(scope).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `audit-shots/${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => {
    const root = document.documentElement;
    root.dataset.theme = "light";
    root.classList.remove("dark");
  });
}

test("Saved pins: filter, search, link, rollback on failed unpin, and unpin", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);

  // Create synthetic personal note, prayer, and reminder and pin each through the real APIs.
  const dueOn = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const noteRes = await page.request.post("/api/account/notes", { headers: { origin }, data: { action: "note", title: "Sunday reflection", body: "Notes from study." } });
  const prayerRes = await page.request.post("/api/account/prayers", { headers: { origin }, data: { action: "create", title: "Peace for family", body: "" } });
  const reminderRes = await page.request.post("/api/account/reminders", { headers: { origin }, data: { action: "create", title: "Call mentor", dueOn } });
  expect(noteRes.ok() && prayerRes.ok() && reminderRes.ok()).toBe(true);
  const [note, prayer, reminder] = await Promise.all([noteRes.json(), prayerRes.json(), reminderRes.json()]);

  for (const [itemType, itemId] of [["note", note.id], ["prayer", prayer.id], ["reminder", reminder.id]] as const) {
    const pinRes = await page.request.post("/api/account/pins", { headers: { origin }, data: { itemType, itemId } });
    expect(pinRes.ok()).toBe(true);
  }

  await page.goto("/account/saved");
  const screen = page.locator("[data-saved-phone]"), rows = screen.locator("[data-saved-row]");
  await expect(page.locator("[data-free-phone-header] [data-phone-destination]")).toHaveText("Saved");
  // Legacy prayer pins are safely filtered out; only the note and reminder render.
  await expect(rows).toHaveCount(2);
  await expect(screen.locator('[data-saved-row="prayer"]')).toHaveCount(0);
  await expect(screen.getByRole("button", { name: "Saved · 2" })).toBeVisible();
  await audit(page, "saved");

  // Each row opens its sheet, which links to the item's real screen (a reminder opens that very item).
  const sheet = page.locator("[data-saved-detail]");
  for (const [kind, href] of [["note", /^\/account\/notes$/], ["reminder", /^\/account\/calendar\?open=[^&]+&day=\d{4}-\d{2}-\d{2}$/]] as const) {
    await screen.locator(`[data-saved-row="${kind}"]`).click();
    await expect(sheet.getByRole("link", { name: "Open" })).toHaveAttribute("href", href);
    if (kind === "note") await audit(page, "saved-detail", "[data-saved-detail]");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  }

  // Filter chips narrow the list; Prayers chip is omitted when legacy prayer pins are filtered out.
  const chips = screen.getByRole("navigation", { name: "Saved filters" });
  await expect(chips.getByRole("button", { name: "Prayers" })).toHaveCount(0);
  for (const [chip, kind, title] of [["Notes", "note", "Sunday reflection"], ["Reminders", "reminder", "Call mentor"]] as const) {
    await chips.getByRole("button", { name: chip }).click();
    await expect(rows).toHaveCount(1);
    await expect(screen.locator(`[data-saved-row="${kind}"]`)).toContainText(title);
  }
  await expect(screen.getByRole("button", { name: "Reminders · 1" })).toBeVisible();
  await chips.getByRole("button", { name: "All" }).click();
  await expect(rows).toHaveCount(2);

  // Search filters the bookmarks and shows the empty state when nothing matches (including the hidden legacy prayer pin).
  const search = screen.getByRole("searchbox", { name: "Search saved" });
  await search.fill("Sunday");
  await expect(rows).toHaveCount(1);
  await search.fill("Peace");
  await expect(screen.getByText("Nothing here yet")).toBeVisible();
  await expect(screen.getByText("Try another filter or explore Discover.")).toBeVisible();
  await audit(page, "saved-no-match");
  await search.fill("");
  await expect(rows).toHaveCount(2);

  // A failed removal keeps the item and says so.
  await page.route("**/api/account/pins", (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "fail" }) })
      : route.continue(),
  );
  await screen.locator('[data-saved-row="note"]').click();
  await sheet.getByRole("button", { name: "Remove from Saved" }).click();
  await expect(sheet.getByRole("alert")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(rows).toHaveCount(2);
  await page.unroute("**/api/account/pins");

  // A real removal persists across a reload.
  await screen.locator('[data-saved-row="note"]').click();
  await Promise.all([
    page.waitForResponse((res) => res.url().endsWith("/api/account/pins") && res.request().method() === "DELETE" && res.ok()),
    sheet.getByRole("button", { name: "Remove from Saved" }).click(),
  ]);
  await expect(rows).toHaveCount(1);
  await page.reload();
  await expect(page.locator("[data-saved-phone] [data-saved-row]")).toHaveCount(1);

  // Desktop (1280px) has the phone's search and chips; a row opens a window in the middle of the screen, not the drawer at its foot.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(rows).toHaveCount(1);
  await chips.getByRole("button", { name: "Reminders" }).click();
  await expect(rows).toHaveCount(1);
  await expect(screen.getByRole("heading", { name: "Reminders · 1" }).filter({ visible: true })).toBeVisible();
  // The notes link belongs to All only.
  await expect(screen.getByRole("link", { name: "Notes", exact: true })).toHaveCount(0);
  await chips.getByRole("button", { name: "All" }).click();
  await screen.locator("[data-desktop-search]").getByRole("searchbox").fill("mentor");
  await expect(rows).toHaveCount(1);
  await screen.locator("[data-desktop-search]").getByRole("searchbox").fill("");
  await expect(rows).toHaveCount(1);
  await screen.locator('[data-saved-row="reminder"]').click();
  await expect(sheet).toBeVisible();
  await expect.poll(async () => { const box = await sheet.boundingBox(); return !!box && box.x > 200 && box.x + box.width < 1080 && box.y > 40 && box.y + box.height < 760; }).toBe(true);
  await audit(page, "saved-desktop-dialog", "[data-saved-detail]");
  await sheet.getByRole("button", { name: "Remove from Saved" }).click();
  await expect(rows).toHaveCount(0);
  // Both visible pin kinds (note above, reminder) are removed from here; only the hidden legacy prayer pin remains on the backend.
  expect(((await (await page.request.get("/api/account/pins")).json()) as { pins?: Array<{ itemType: string; itemId: string }> }).pins ?? [])
    .toEqual([expect.objectContaining({ itemType: "prayer", itemId: prayer.id })]);

  // A verse saved in the Bible is on Saved too: the same record, under its own chip.
  const verse = await page.request.post("/api/account/bible/saved", { headers: { origin }, data: { kind: "highlight", version: "KJV", range: { book: "JHN", chapter: 3, verse: 16 }, color: "sage" } });
  expect(verse.ok()).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  const phone = page.locator("[data-saved-phone]");
  await phone.getByRole("navigation", { name: "Saved filters" }).getByRole("button", { name: "Highlights" }).click();
  await expect(phone.locator("[data-saved-row]")).toHaveCount(1);
  await expect(phone.locator('[data-saved-row="highlight"]')).toContainText("John 3:16");
  await phone.locator('[data-saved-row="highlight"]').click();
  const verseSheet = page.locator("[data-saved-detail]");
  await expect(verseSheet.getByRole("link", { name: "Open" })).toHaveAttribute("href", "/bible?v=KJV&ref=JHN.3&verse=16");
  await verseSheet.getByRole("button", { name: "Remove from Saved" }).click();
  await expect(verseSheet).toBeHidden();
  expect(((await (await page.request.get("/api/account/bible/saved")).json()) as { saved: unknown[] }).saved).toEqual([]);
});
