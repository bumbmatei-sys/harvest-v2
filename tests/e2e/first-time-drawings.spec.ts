import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The first time a tool is empty it shows its drawing with buttons of one size (founder, 23 Dec 2026): People, Files and Events, phone and desktop.
test("People, Files and Events show their drawing, with one button size", async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const empty = page.locator('[data-slot="empty"]').filter({ visible: true });
  const looks: string[] = [];
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [path, drawing] of [["crm/people", "emptyPeople"], ["files", "emptyFiles"], ["events", "emptyEvents"]]) {
      await page.goto(`/workspaces/${tenant}/${path}`);
      await expect(empty.locator(`svg[data-illustration="${drawing}"]`), `${path} ${width}`).toBeVisible();
      // Events: the same shared empty state as the others, with no grid of tilted cards behind it.
      if (path === "events") for (const mode of ["light", "dark"] as const) {
        await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
        await settleForAxe(page);
        await page.screenshot({ path: `audit-shots/events-empty-${width}-${mode}.png` });
      }
      if (width !== 390) continue;
      const found = await empty.locator('[data-slot="empty-content"] :is(a, button)').evaluateAll((nodes) => nodes.map((node) => `${Math.round(node.getBoundingClientRect().height)} ${getComputedStyle(node).fontSize}`));
      expect(found.length, path).toBeGreaterThan(0);
      looks.push(...found.map((look) => `${path}: ${look}`));
    }
  }
  // Every button on the three phone screens: 44px and one letter size.
  expect(new Set(looks.map((look) => look.split(": ")[1])).size, looks.join(", ")).toBe(1);
  expect(looks[0]).toContain(": 44 ");
  await page.goto(`/workspaces/${tenant}/files`);
  await expect(page.getByRole("heading", { name: "Files", exact: true })).toBeVisible();
  await expect(empty).toHaveCSS("border-top-width", "0px");
});
