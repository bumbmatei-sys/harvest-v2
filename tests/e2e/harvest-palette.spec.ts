import { mkdir } from "node:fs/promises";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { themeRegistry } from "../../src/lib/theme-registry";
const rgb = (hex: string) => `rgb(${hex.match(/[0-9a-f]{2}/g)!.map((pair) => parseInt(pair, 16)).join(", ")})`;

// Default palette (Original, Harvest Mobile, 3 Dec 2026): primary buttons use the theme's action fill with its paired text in Day and Night.
// Captures a few screens with a primary button at desktop in both schemes. HARVEST_PALETTE_SHOTS=before names the files for the pre-change capture.
const evidence = "docs/screenshots/harvest-palette", phase = process.env.HARVEST_PALETTE_SHOTS ?? "after";
test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });

test("Original primary buttons use the action fill with its paired text in light and dark", async ({ page }) => {
  test.setTimeout(240_000);
  await mkdir(evidence, { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Palette Church", audience: "church" } })).json()).tenantId as string;
  const screens = [["ministries", "/workspaces"], ["crm-people", `/workspaces/${tenant}/crm/people`], ["settings-form", `/workspaces/${tenant}/crm/settings/fields`], ["settings-popup", `/workspaces/${tenant}/settings`], ["campaigns", `/workspaces/${tenant}/campaigns`]] as const;
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    for (const [name, path] of screens) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      // The old ministry settings address opens the Settings pop-up: its own heading and buttons are what a person sees there.
      const popup = name === "settings-popup", root = popup ? page.getByRole("dialog") : page.locator("body");
      await expect(root.getByRole("heading", { level: popup ? 2 : 1 }).first()).toBeVisible();
      await page.mouse.move(0, 0);
      await settleForAxe(page);
      if (phase === "after") {
        const button = root.locator('[data-slot="button"]:not([data-variant]):visible, [data-slot="button"][data-variant="default"]:visible').first();
        if (await button.count()) {
          const colors = await button.evaluate((node) => { const style = getComputedStyle(node); return { background: style.backgroundColor, color: style.color }; });
          expect(colors.background, `${name} ${scheme} primary fill`).toBe(rgb(themeRegistry.original[scheme]["--action-fill"]));
          expect(colors.color, `${name} ${scheme} primary text`).toBe(rgb(themeRegistry.original[scheme]["--action-fill-foreground"]));
        }
      }
      await page.screenshot({ path: `${evidence}/${phase}-${name}-${scheme}.png`, fullPage: true });
    }
  }
});
