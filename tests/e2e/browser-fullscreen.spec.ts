import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Office Browser on phones: Full screen fills the screen with the site and comes back by the button or by Back, with the same frame.
const local = `${origin.replace("127.0.0.1", "localhost")}/offline.html`;

test("phone browser: full screen in, out by button, out by Back, the same frame", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `full-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/browser`);
  const item = page.getByTestId("browser-more-fullscreen"), frame = page.getByTestId("browser-frame"), content = page.locator('[data-testid="browser-content"][data-state="active"]');
  // Nothing open: the choice is there and switched off.
  await page.getByTestId("browser-more").click();
  await expect(item).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  const field = page.getByTestId("browser-address-input");
  await field.fill(local);
  await field.press("Enter");
  await expect(frame).toHaveAttribute("data-state", "loaded");
  // A mark on the element: a remounted frame would lose it.
  await frame.evaluate((element) => { (element as HTMLElement).dataset.kept = "yes"; });
  const enter = async () => {
    await page.getByTestId("browser-more").click();
    await page.screenshot({ path: "audit-shots/browser-full/menu-390-light.png" });
    await item.click();
    await expect(content).toHaveAttribute("data-full", "");
    await expect.poll(async () => (await frame.boundingBox())!.height).toBe(844);
    expect((await frame.boundingBox())!.width).toBe(390);
    const exit = (await page.getByTestId("browser-exit-fullscreen").boundingBox())!;
    // Bottom right, clear of both edges.
    expect([exit.x, exit.y, exit.width, exit.height]).toEqual([390 - 16 - 44, 844 - 16 - 44, 44, 44]);
  };
  const left = async () => {
    await expect(content).not.toHaveAttribute("data-full", "");
    await expect(page.getByTestId("browser-band")).toBeVisible();
    await expect(frame).toHaveAttribute("data-kept", "yes");
    await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/browser`));
    // The bottom bar is what a tap there reaches again.
    expect(await page.evaluate(() => Boolean(document.elementFromPoint(195, 815)?.closest("nav, [data-phone-dock]")))).toBe(true);
  };
  await enter();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: `audit-shots/browser-full/full-390-${scheme}.png` });
  }
  await page.getByTestId("browser-exit-fullscreen").click();
  await left();
  await enter();
  await page.goBack();
  await left();
});
