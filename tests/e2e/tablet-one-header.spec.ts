import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { adsVisible } from "../../src/lib/navigation";

// Between 768 and 1023 a full-screen page draws one header. A list keeps the bottom bar, an editor hides it, and no button is under the bar.
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
test.use({ reducedMotion: "reduce" });
const headers = { origin };
const headersShown = (page: Page) => page.evaluate(() => [...document.querySelectorAll("header")].filter((node) => {
  const box = node.getBoundingClientRect();
  return box.height > 20 && box.top < 80 && box.width > 300 && getComputedStyle(node).visibility !== "hidden";
}).length);

test("full-screen pages show one header on a tablet", async ({ page }) => {
  test.setTimeout(600_000);
  mkdirSync(shots, { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const id = randomUUID(), url = `/api/workspaces/${tenant}/events/${id}`, start = new Date(Date.now() + 86_400_000);
  await page.request.put(url, { headers, data: { version: 0, title: "Summer picnic", description: "Everyone is welcome.", timeZone: "UTC", capacity: null, reminderMinutes: 1440, joinUrl: null, location: "Riverside Park", startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 3_600_000).toISOString() } });
  const base = `/workspaces/${tenant}`;
  const screens = [["services", `${base}/services`], ["follow-up", `${base}/connect/follow-up`], ["waiting", `${base}/connect/waiting`], ["livestream", `${base}/livestream`],
    ["your-page", `${base}/link-in-bio`], ["event", `${base}/events/${id}/edit`], ["accounts", `${base}/social/accounts`], ["plans", `${base}/reading-plans`], ...(adsVisible ? [["ads", `${base}/social/ads`] as const] : []), ["requests", `${base}/requests`], ["discover", `${base}/discover`],
    ["privacy", `${base}/crm/privacy-requests`], ["givers", `${base}/giving/donors`], ["pledges", `${base}/giving/pledges`]] as const;
  // Editors hide the bar; Social accounts is a page of Settings, which has none.
  const editors = new Set(["your-page", "event", "accounts"]);
  // Privacy requests is a list under People that draws no bottom bar.
  editors.add("privacy");
  // Requests and Discover draw no header of their own: the one header is the app's, with its Back.
  const appHeader = new Set(["requests", "discover"]);
  const wrong: string[] = [];
  for (const width of [768, 820, 1023]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const [name, path] of screens) {
      const response = await page.goto(path);
      if (response?.status() !== 200) { wrong.push(`${name}: ${response?.status()}`); continue; }
      await expect(page.locator("[data-hydrated=true]")).toBeVisible({ timeout: 60_000 });
      // Wait for what the page loads by itself (Ads reads its accounts after it is drawn).
      await expect(page.locator("[data-testid=ads-loading], main [aria-busy=true]")).toHaveCount(0, { timeout: 60_000 });
      await page.waitForLoadState("networkidle");
      const count = await headersShown(page), dock = await page.locator("[data-phone-dock]").filter({ visible: true }).count();
      // No shell header and no bottom bar; one way back. The event editor draws its Back on the cover, not in a header bar.
      const shell = await page.locator("[data-shell-header]").filter({ visible: true }).count();
      const back = await page.getByRole("button", { name: "Back", exact: true }).or(page.getByRole("link", { name: "Back", exact: true })).filter({ visible: true }).count();
      // A list keeps the bottom bar; an editor (and a Settings page) has none. Either way no button sits under the bar.
      const bars = editors.has(name) ? 0 : 1;
      if (shell !== (appHeader.has(name) ? 1 : 0) || dock !== bars || count > 1 || back !== 1) wrong.push(`${name} ${width}: ${shell} shell, ${count} headers, ${dock} bars, ${back} back`);
      const covered = await page.evaluate(() => {
        const bar = [...document.querySelectorAll("[data-phone-dock]")].map((node) => node.getBoundingClientRect()).find((box) => box.height > 0);
        if (!bar) return [];
        return [...document.querySelectorAll("main button, main a[data-button]")].filter((node) => {
          const box = node.getBoundingClientRect();
          return box.height > 0 && box.bottom > bar.top + 1 && box.top < bar.bottom && box.right > bar.left && box.left < bar.right && box.bottom <= innerHeight;
        }).map((node) => node.textContent?.trim());
      });
      if (covered.length) wrong.push(`${name} ${width}: under the bar: ${covered.join(", ")}`);
      // The header band reaches both edges.
      const band = await page.locator("[data-tablet-screen] header.phone-header-curve").filter({ visible: true }).first().boundingBox({ timeout: 1000 }).catch(() => null);
      if (band && (Math.abs(band.x) > 1 || Math.abs(band.width - width) > 1)) wrong.push(`${name} ${width}: header ${Math.round(band.x)}+${Math.round(band.width)}`);
      if (width === 820) await page.screenshot({ path: `${shots}/tablet-${name}.png` });
    }
  }
  expect(wrong).toEqual([]);
});
