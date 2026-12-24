import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// At 390 the empty screen's own button, at 1440 the page's.
for (const width of [390, 1440]) {
  test(`a tap on Upload made before the page is ready opens the dialog, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
    // The scripts are held until the tap is made.
    let release = () => {};
    const gate = new Promise<void>((done) => { release = done; });
    await page.route("**/_next/static/**/*.js*", async (route) => { await gate; await route.continue(); });
    await page.goto(`/workspaces/${tenant}/files`, { waitUntil: "commit" });
    await page.getByRole("button", { name: "Upload", exact: true }).filter({ visible: true }).first().click();
    release();
    await expect(page.getByRole("dialog", { name: "Upload a file" })).toBeVisible();
  });
}
