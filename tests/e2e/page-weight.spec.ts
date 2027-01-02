import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// What every page carries. The color themes are one cached style sheet: they must not travel inside the page again.
test("a page does not carry the color themes, and the chosen theme still paints it", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const html = await (await page.request.get(`/workspaces/${tenant}/home`)).text();
  expect(html).not.toContain("--shell-canvas:");
  await page.goto(`/workspaces/${tenant}/home`);
  const canvas = (brand: string, theme: string) => page.evaluate(([b, t]) => {
    document.documentElement.dataset.brandTheme = b!; document.documentElement.dataset.theme = t!;
    return getComputedStyle(document.documentElement).getPropertyValue("--shell-canvas").trim();
  }, [brand, theme]);
  const seen = [await canvas("original", "light"), await canvas("original", "dark"), await canvas("terracotta", "light"), await canvas("terracotta", "dark")];
  expect(seen.every(Boolean)).toBe(true);
  expect(new Set(seen).size).toBe(4);
});
