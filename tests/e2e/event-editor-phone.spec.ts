import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The event editor on a phone: Back stays on screen however far the page is scrolled, and the page ends at its bottom buttons.
test.use({ actionTimeout: 60_000, reducedMotion: "reduce", viewport: { width: 390, height: 700 } });

test("the event editor keeps Back at the top and ends just above its buttons", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Chapel", audience: "church" } })).json()).tenantId as string;
  // A saved event has every row, so the page scrolls.
  const id = randomUUID(), start = Date.now() + 3 * 86_400_000;
  expect((await page.request.put(`/api/workspaces/${tenant}/events/${id}`, { headers: { origin }, data: { version: 0, title: "Harvest supper", description: "An evening together.", location: "Community hall", timeZone: "UTC", capacity: 40, reminderMinutes: null, joinUrl: null,
    startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString() } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/events/${id}`);
  const editor = page.locator("[data-event-builder]"), back = editor.getByRole("button", { name: "Back" }).filter({ visible: true });
  await expect(editor.locator("[data-event-row=when]")).toBeVisible({ timeout: 120_000 });
  for (const width of [360, 390, 430]) for (const colorScheme of ["light", "dark"] as const) {
    await page.setViewportSize({ width, height: 700 });
    await page.emulateMedia({ colorScheme });
    // The app keeps its own light or dark choice on the device; the system setting alone does not change it.
    await page.evaluate((mode) => { localStorage.setItem("harvest-color-mode", mode); document.documentElement.dataset.theme = mode; document.documentElement.classList.toggle("dark", mode === "dark"); }, colorScheme);
    await page.evaluate(() => { window.scrollTo(0, 0); for (const element of document.querySelectorAll("main, [data-shell-content]")) element.scrollTop = 0; });
    await expect(editor.locator("[data-event-top-bar]")).toHaveAttribute("data-event-top-bar", "clear");
    await page.screenshot({ path: `${process.env.B5_SHOTS ?? "audit-shots"}/event-editor-top-${width}-${colorScheme}.png`, animations: "disabled" });
    // To the very end, whichever element scrolls.
    await page.evaluate(() => { for (const element of [document.scrollingElement!, ...document.querySelectorAll("main, [data-shell-content]")]) element.scrollTop = element.scrollHeight; });
    await expect(editor.locator("[data-event-top-bar]")).toHaveAttribute("data-event-top-bar", "solid");
    await page.screenshot({ path: `${process.env.B5_SHOTS ?? "audit-shots"}/event-editor-end-${width}-${colorScheme}.png`, animations: "disabled" });
    expect(await page.evaluate(() => Math.max(...[document.scrollingElement!, ...document.querySelectorAll("main, [data-shell-content]")].map((element) => element.scrollTop))), `${width}: the page scrolls`).toBeGreaterThan(60);
    await expect(back, `${width} ${colorScheme}: Back after scrolling`).toBeInViewport({ ratio: 1 });
    const gap = await editor.evaluate((screen) => {
      const button = screen.querySelector<HTMLElement>(":scope > .fixed [data-event-primary]")!;
      // The lowest edge of anything in the page itself (the fixed bar left out).
      const ends = [...screen.querySelectorAll<HTMLElement>(":scope > div:not(.fixed) *")].filter((element) => element.checkVisibility()).map((element) => element.getBoundingClientRect().bottom);
      return button.getBoundingClientRect().top - Math.max(...ends);
    });
    expect(gap, `${width}: space above the buttons`).toBeGreaterThanOrEqual(8);
    expect(gap, `${width}: space above the buttons`).toBeLessThanOrEqual(28);
  }
});
