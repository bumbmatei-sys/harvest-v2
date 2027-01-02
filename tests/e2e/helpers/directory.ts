import type { Locator, Page } from "@playwright/test";

/** The Directory's list is chosen in Filters: all of it, what the person follows, or their requests. `scope` holds the Filters button. */
export async function showInDirectory(page: Page, scope: Locator, value: "all" | "following" | "requests") {
  await scope.getByRole("button", { name: /^Filters/ }).filter({ visible: true }).first().click();
  const filters = page.locator("[data-church-filters]");
  await filters.getByLabel("Show", { exact: true }).selectOption(value);
  await filters.getByRole("button", { name: "Show results" }).click();
}
