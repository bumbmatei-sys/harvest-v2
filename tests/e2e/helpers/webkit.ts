import type { Locator, Page } from "@playwright/test";
import { expect } from "./test";

const inWebKit = (page: Page) => page.context().browser()?.browserType().name() === "webkit";

/** WebKit reports a background request cancelled by leaving the page, and a late layout measurement, as page errors. Chromium does not. */
export const webkitNoise = (page: Page, message: string) => inWebKit(page)
  && /due to access control checks\.$|^ResizeObserver loop completed with undelivered notifications\.$/.test(message);

/** Waits until React has the field: what is typed before that stays in the box but the app never hears it. */
export async function attached(field: Locator) {
  await expect.poll(() => field.evaluate((node) => Object.keys(node).some((key) => key.startsWith("__reactProps")))).toBe(true);
}
