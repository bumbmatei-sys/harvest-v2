import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A new reading plan on a phone: at the end of the page the Save and Send buttons sit 12px above the edge.
test.use({ actionTimeout: 60_000, reducedMotion: "reduce", viewport: { width: 390, height: 700 } });

test("a new reading plan ends 12px under its buttons on a phone", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Chapel", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/reading-plans/new`);
  const editor = page.locator("[data-plan-editor]"), save = editor.getByRole("button", { name: "Save", exact: true });
  await expect(save).toBeVisible({ timeout: 120_000 });
  // Enough days that the page scrolls.
  for (let n = 0; n < 8; n++) {
    await editor.getByRole("button", { name: "Add day" }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  }
  for (const width of [360, 390, 430]) for (const colorScheme of ["light", "dark"] as const) {
    await page.setViewportSize({ width, height: 700 });
    await page.emulateMedia({ colorScheme });
    await page.evaluate((mode) => { localStorage.setItem("harvest-color-mode", mode); document.documentElement.dataset.theme = mode; document.documentElement.classList.toggle("dark", mode === "dark"); }, colorScheme);
    await page.evaluate(() => { for (const element of [document.scrollingElement!, ...document.querySelectorAll("main, [data-shell-content]")]) element.scrollTop = element.scrollHeight; });
    await page.screenshot({ path: `${process.env.B5_SHOTS ?? "audit-shots"}/plan-end-${width}-${colorScheme}.png`, animations: "disabled" });
    const below = await save.evaluate((button) => {
      const around: string[] = [];
      for (let node = button.parentElement; node; node = node.parentElement) { const style = getComputedStyle(node); if (parseFloat(style.paddingBottom) || parseFloat(style.marginBottom)) around.push(`${node.tagName}.${(node.getAttribute("class") ?? "").slice(0, 60)} pb=${style.paddingBottom} mb=${style.marginBottom}`); }
      return { gap: innerHeight - button.getBoundingClientRect().bottom, around };
    });
    expect(below.gap, `${width}: under the buttons ${below.around.join(" | ")}`).toBeLessThanOrEqual(14);
    expect(below.gap).toBeGreaterThanOrEqual(10);
  }
});
