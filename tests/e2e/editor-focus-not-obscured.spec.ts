import { expect as playwrightExpect, test, type Page } from "./helpers/test";
import { signIn, origin } from "./helpers/session";

// WCAG 2.4.11 Focus Not Obscured: on a phone the shared EditorShell's sticky step bar must never cover the field keyboard focus lands on,
// walking forward (Tab) and back (Shift+Tab). The shared shell reserves room for the bar with scroll-padding, so this holds for every editor.
const expect = playwrightExpect.configure({ timeout: 15_000 });
const off = process.env.HARVEST_SHELL_MODES === "disabled";
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });

// The project wizard keeps the shared step bar on phones (other editors show their own phone steps).
async function projectEditor(page: Page) {
  await signIn(page);
  const ministry = await page.request.post("/api/workspaces", { headers: { origin }, data: { audience: "church", name: "Grace Church" } });
  expect(ministry.status()).toBe(201);
  const tenant = (await ministry.json()).tenantId as string;
  const draft = await page.request.post(`/api/workspaces/${tenant}/campaigns/drafts`, { headers: { origin, "Idempotency-Key": crypto.randomUUID() }, data: { type: "conference" } });
  expect(draft.ok()).toBe(true);
  return `/workspaces/${tenant}/campaigns/drafts/${(await draft.json()).id as string}?step=basics`;
}

/** Where the focused element sits against the sticky step bar, for a focused element inside the editor's form (null otherwise). */
const focusAgainstBar = (page: Page) => page.evaluate(() => {
  const active = document.activeElement as HTMLElement | null;
  const bar = document.querySelector<HTMLElement>("[data-slot='editor-step-bar']");
  if (!active || !bar || bar.contains(active) || !active.closest("[data-editor-hosted] section")) return null;
  const field = active.getBoundingClientRect(), covered = bar.getBoundingClientRect();
  if (field.width === 0 || field.height === 0) return null;
  return { name: `${active.tagName} ${active.getAttribute("name") ?? active.getAttribute("aria-label") ?? (active.textContent ?? "").trim().slice(0, 30)}`,
    fieldTop: Math.round(field.top), barBottom: Math.round(covered.bottom), overlap: field.top < covered.bottom - 0.5 && field.bottom > covered.top + 0.5 };
});

test("phone: Tab and Shift+Tab through the editor never leave the focused field under the sticky step bar", async ({ page }) => {
  test.skip(off, "flag off: no step bar");
  test.setTimeout(180_000);
  // 390px wide and short, so the form scrolls under the bar.
  await page.setViewportSize({ width: 390, height: 560 });
  const url = await projectEditor(page);
  await page.goto(url);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(page.locator("[data-editor-hosted]")).toBeVisible();
  const bar = page.locator("[data-slot='editor-step-bar']");
  await expect(bar).toBeVisible();
  // The form is taller than the viewport, so focus moves have to scroll it.
  expect(await page.locator("#main-content").evaluate((main) => main.scrollHeight - main.clientHeight)).toBeGreaterThan(100);

  await page.locator("[data-editor-hosted] section").getByRole("textbox").first().focus();
  const checked: string[] = [];
  const covered: unknown[] = [];
  for (const key of ["Tab", "Shift+Tab"] as const) {
    for (let step = 0; step < 14; step++) {
      await page.keyboard.press(key);
      const at = await focusAgainstBar(page);
      if (!at) continue;
      checked.push(`${key} ${at.name}`);
      if (at.overlap) covered.push({ key, ...at });
    }
  }
  // Both directions reached form fields, and none of them sat under the bar.
  expect(checked.filter((entry) => entry.startsWith("Tab ")).length).toBeGreaterThan(3);
  expect(checked.filter((entry) => entry.startsWith("Shift+Tab ")).length).toBeGreaterThan(3);
  expect(covered).toEqual([]);
});
