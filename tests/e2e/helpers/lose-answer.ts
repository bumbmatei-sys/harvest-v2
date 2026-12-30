import { expect, type Page } from "@playwright/test";

/** What the screen says when no usable answer came back (docs/plans/done-twice.md). */
export const saidLost = "No answer came back, so this may already be saved.";

/** The next save reaches the server, and its answer never reaches the page. */
export async function loseAnswer(page: Page, path: RegExp) {
  let lost = false;
  await page.route(path, async (route) => {
    if (lost || route.request().method() !== "POST") return route.fallback();
    lost = true;
    // The server took it: the test is about a saved record, not a refused one.
    // On its own connection: a kept one the server has just closed answers the fetch with a reset.
    expect((await route.fetch({ headers: { ...await route.request().allHeaders(), connection: "close" } })).ok()).toBe(true);
    await route.abort();
  });
}
