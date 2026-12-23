import { expect as playwrightExpect, test, type Page } from "./helpers/test";
import { signIn, origin } from "./helpers/session";

// WCAG 2.4.11 Focus Not Obscured: on a phone nothing the shared EditorShell pins to the screen (header, save bar) may cover the field keyboard focus
// lands on, walking forward (Tab) and back (Shift+Tab). The shared shell reserves room with scroll-padding, so this holds for every editor.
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

/** Whether something pinned lies over the focused element's middle, for a focused element inside the editor's form (null otherwise). */
const focusAgainstPinned = (page: Page) => page.evaluate(() => {
  const active = document.activeElement as HTMLElement | null;
  if (!active || !active.closest("[data-editor-hosted] section")) return null;
  const field = active.getBoundingClientRect();
  if (field.width === 0 || field.height === 0) return null;
  let at = document.elementFromPoint(field.left + field.width / 2, field.top + field.height / 2) as HTMLElement | null, overlap = at === null;
  for (; at && !at.contains(active); at = at.parentElement) if (["sticky", "fixed"].includes(getComputedStyle(at).position)) overlap = true;
  return { name: `${active.tagName} ${active.getAttribute("name") ?? active.getAttribute("aria-label") ?? (active.textContent ?? "").trim().slice(0, 30)}`, fieldTop: Math.round(field.top), overlap };
});

test("phone: Tab and Shift+Tab through the editor never leave the focused field under anything pinned", async ({ page }) => {
  test.skip(off, "flag off: no hosted editor");
  test.setTimeout(180_000);
  // 390px wide and short, so the form has to scroll.
  await page.setViewportSize({ width: 390, height: 560 });
  const url = await projectEditor(page);
  await page.goto(url);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await expect(page.locator("[data-editor-hosted]")).toBeVisible();
  await expect(page.locator("[data-editor-phone-steps] [data-layout=rail]")).toBeVisible();
  // The form is taller than the viewport, so focus moves have to scroll it.
  expect(await page.locator("#main-content").evaluate((main) => main.scrollHeight - main.clientHeight)).toBeGreaterThan(100);

  await page.locator("[data-editor-hosted] section").getByRole("textbox").first().focus();
  const checked: string[] = [];
  const covered: unknown[] = [];
  for (const key of ["Tab", "Shift+Tab"] as const) {
    for (let step = 0; step < 14; step++) {
      await page.keyboard.press(key);
      const at = await focusAgainstPinned(page);
      if (!at) continue;
      checked.push(`${key} ${at.name}`);
      if (at.overlap) covered.push({ key, ...at });
    }
  }
  // Both directions reached form fields, and none of them sat under anything pinned.
  expect(checked.filter((entry) => entry.startsWith("Tab ")).length).toBeGreaterThan(3);
  expect(checked.filter((entry) => entry.startsWith("Shift+Tab ")).length).toBeGreaterThan(3);
  expect(covered).toEqual([]);
});
