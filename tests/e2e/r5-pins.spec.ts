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
  const section = page.locator("[data-saved-pins]");
  await expect(section).toBeVisible();
  await expect(section.locator("[data-pin-row]")).toHaveCount(3);
  await audit(page, "saved-pins");

  // Links point to real item screens.
  await expect(section.locator('[data-pin-row="note"] a')).toHaveAttribute("href", "/account/notes");
  await expect(section.locator('[data-pin-row="prayer"] a')).toHaveAttribute("href", /^\/account\/prayer\?open=/);
  await expect(section.locator('[data-pin-row="reminder"] a')).toHaveAttribute("href", /^\/account\/calendar\?open=[^&]+&day=\d{4}-\d{2}-\d{2}$/);

  // Filter chips narrow the list.
  const chips = section.getByRole("navigation", { name: "Filter pinned items" });
  await chips.getByRole("button", { name: "Notes" }).click();
  await expect(section.locator("[data-pin-row]")).toHaveCount(1);
  await expect(section.locator('[data-pin-row="note"]')).toContainText("Sunday reflection");
  await chips.getByRole("button", { name: "Prayers" }).click();
  await expect(section.locator("[data-pin-row]")).toHaveCount(1);
  await expect(section.locator('[data-pin-row="prayer"]')).toContainText("Peace for family");
  await chips.getByRole("button", { name: "Reminders" }).click();
  await expect(section.locator("[data-pin-row]")).toHaveCount(1);
  await expect(section.locator('[data-pin-row="reminder"]')).toContainText("Call mentor");
  await chips.getByRole("button", { name: "All" }).click();
  await expect(section.locator("[data-pin-row]")).toHaveCount(3);

  // Search filters pins and shows compact empty state when no match.
  const search = section.getByRole("searchbox", { name: "Search pinned items" });
  await search.fill("Peace");
  await expect(section.locator("[data-pin-row]")).toHaveCount(1);
  await search.fill("nonexistent-pin-query");
  await expect(section.getByText("No matching pinned items")).toBeVisible();
  await search.fill("");
  await expect(section.locator("[data-pin-row]")).toHaveCount(3);

  // Failed DELETE rolls back optimistically and shows destructive Alert.
  await page.route("**/api/account/pins", (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "fail" }) })
      : route.continue(),
  );
  await section.locator('[data-pin-row="note"] [data-unpin-button]').click();
  await expect(section.locator("[data-pins-error]")).toBeVisible();
  await expect(section.locator("[data-pin-row]")).toHaveCount(3);
  await page.unroute("**/api/account/pins");

  // Real unpin persists across reload.
  await Promise.all([
    page.waitForResponse((res) => res.url().endsWith("/api/account/pins") && res.request().method() === "DELETE" && res.ok()),
    section.locator('[data-pin-row="note"] [data-unpin-button]').click(),
  ]);
  await expect(section.locator("[data-pin-row]")).toHaveCount(2);
  await page.reload();
  await expect(page.locator("[data-saved-pins] [data-pin-row]")).toHaveCount(2);
});
