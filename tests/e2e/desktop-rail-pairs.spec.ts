import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";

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

  // Ten entries fit at 1440x900: nothing to scroll.
  await expect(rail.getByRole("link")).not.toHaveCount(0);
  await expect(page.locator('[data-slot="sidebar-content"] [data-scroll-fade]')).not.toHaveAttribute("data-fade-end", "true");

  // A low window: an entry that already shows with the list at the top leaves it there.
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/account/churches");
  const list = page.locator('[data-slot="sidebar-content"] [data-scroll-fade]');
  await expect(list.getByRole("link", { name: "Churches" })).toHaveAttribute("aria-current", "page");
  await expect.poll(() => list.evaluate((box) => box.scrollTop)).toBe(0);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/account/profile");
  await page.locator("[data-profile-shortcuts]").getByRole("link", { name: "Saved" }).click();
  await expect(page).toHaveURL(/\/account\/saved$/);
  await current("Profile");
});
