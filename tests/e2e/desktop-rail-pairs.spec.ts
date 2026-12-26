import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The shorter desktop rail (founder, 22 Dec 2026): Library holds Courses and Resources, Calendar holds All and Events; Saved and Settings are on the profile.
test("desktop rail: two entries with chips, and Saved on the profile", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const rail = page.getByRole("navigation", { name: "Harvest" });
  const current = (name: string) => expect(page.locator('[data-slot="sidebar"]').getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
  // A new account has no course, so Library opens the resources.
  await page.goto("/account/library");
  await expect(page).toHaveURL(/\/account\/resources$/);
  await current("Library");
  const chips = page.locator("[data-page-chips]");
  await expect(chips.getByRole("link", { name: "Resources" })).toHaveAttribute("aria-current", "page");
  await chips.getByRole("link", { name: "Courses" }).click();
  await expect(page).toHaveURL(/\/account\/learning$/);
  await current("Library");

  await page.goto("/account/calendar");
  await current("Calendar");
  await chips.getByRole("link", { name: "Events" }).click();
  await expect(page).toHaveURL(/\/account\/events$/);
  await current("Calendar");

  // The entries stand apart, so the list may scroll (founder, 23 Dec 2026); Profile and Sign out stay in view under it.
  await expect(rail.getByRole("link")).not.toHaveCount(0);
  const sidebar = page.locator('[data-slot="sidebar"]');
  await expect(sidebar.getByRole("link", { name: "Profile", exact: true })).toBeInViewport();
  await expect(sidebar.getByRole("button", { name: "Sign out" })).toBeInViewport();

  // Communities is Connect's second view, not an entry of its own.
  await expect(rail.getByRole("link", { name: "Communities" })).toHaveCount(0);
  await page.goto("/account/connect");
  await current("Connect");
  await chips.getByRole("link", { name: "Communities" }).click();
  await expect(page).toHaveURL(/\/account\/communities$/);
  await current("Connect");
  await expect(chips.getByRole("link", { name: "Communities" })).toHaveAttribute("aria-current", "page");
  // The entries stand apart: 4px from circle to name, at least 12px to the next circle, on a low window too.
  for (const height of [900, 768]) {
    await page.setViewportSize({ width: 1024, height });
    const gaps = await page.locator('[data-slot="sidebar-content"] [data-scroll-fade] li').evaluateAll((items) => items.slice(1).map((item, index) => {
      const name = items[index].querySelector("a > span:last-of-type, [aria-disabled] > span:nth-of-type(2)")!.getBoundingClientRect();
      return item.querySelector("span")!.getBoundingClientRect().top - name.bottom;
    }));
    expect(Math.min(...gaps), `gap at ${height}`).toBeGreaterThanOrEqual(12);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  // A low window: an entry that already shows with the list at the top leaves it there.
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/account/library");
  const list = page.locator('[data-slot="sidebar-content"] [data-scroll-fade]');
  await expect(list.getByRole("link", { name: "Library" })).toHaveAttribute("aria-current", "page");
  await expect.poll(() => list.evaluate((box) => box.scrollTop)).toBe(0);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/account/profile");
  await page.locator("[data-profile-shortcuts]").getByRole("link", { name: "Saved" }).click();
  await expect(page).toHaveURL(/\/account\/saved$/);
  await current("Profile");

  // Phone: one header band (title, Chats / Communities, search) at the same height on both views.
  await page.setViewportSize({ width: 390, height: 844 });
  const places: number[][] = [], chipLooks: string[][] = [];
  for (const path of ["/account/connect", "/account/communities"]) {
    await page.goto(path);
    const views = page.locator("[data-phone-views]"), search = page.getByRole("searchbox").first();
    await expect(views).toBeVisible();
    await expect(search).toBeVisible();
    places.push([(await views.boundingBox())!.y, (await search.boundingBox())!.y]);
    // The two chips keep their places, sizes and outline whichever is selected.
    chipLooks.push(await views.getByRole("link").evaluateAll((links) => links.map((link) => { const box = link.getBoundingClientRect(), style = getComputedStyle(link);
      return [box.x, box.y, box.width, box.height, style.borderTopWidth, link.getAttribute("aria-current") ? "selected" : style.borderTopColor].filter((value, index) => index < 5).join(" "); })));
  }
  expect(places[1]).toEqual(places[0]);
  expect(chipLooks[1]).toEqual(chipLooks[0]);

  // Home asks a new account to set itself up first.
  expect((await page.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  // Pictures for review (never committed): the rail at 1440 and on a low window, Connect's two views and Home's favourites on the phone.
  const shots = [["rail-1440", 1440, 900, "/account/connect", "No chats yet"], ["rail-1024", 1024, 768, "/account/communities", "No communities here yet"], ["connect-390", 390, 844, "/account/connect", "No chats yet"],
    ["communities-390", 390, 844, "/account/communities", "No communities here yet"], ["home-390", 390, 844, "/account/welcome", "Favorites"]] as const;
  for (const [name, width, height, path, ready] of shots) {
    await page.setViewportSize({ width, height });
    await page.goto(path);
    await expect(page.getByText(ready).filter({ visible: true }).first()).toBeVisible();
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, scheme);
      await page.screenshot({ path: `audit-shots/rail/${name}-${scheme}.png`, animations: "disabled" });
    }
  }
});
